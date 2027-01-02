import mongoose from 'mongoose';
import { Cart, type CartStatus } from '../model/cart.js';
import { TableVisit } from '../model/dining.js';
import { MenuItem } from '../model/menu.js';
import { notifyCartUpdated, notifyTableChanged } from '../sockets/index.js';
import { HttpError } from '../utils/http-error.js';
import { retryOnWriteConflict } from '../utils/mongo-retry.js';
import { findTableByQrToken } from './qr.js';

const MAX_ITEM_QUANTITY = 50;

export interface CartItemShareSummary {
  customerId: string;
  name: string;
  quantity: number;
  amountLkr: number;
}

export interface CartItemSummary {
  id: string;
  menuItemId: string | null;
  name: string;
  unitPriceLkr: number;
  quantity: number;
  lineTotalLkr: number;
  addedByCustomerId: string | null;
  addedByName: string | null;
  shares: CartItemShareSummary[];
}

export interface CartParticipantSummary {
  customerId: string;
  name: string;
  isHost: boolean;
  orderedAmountLkr: number;
}

export interface CartSummary {
  id: string;
  currentRound: number;
  status: CartStatus;
  participants: CartParticipantSummary[];
  items: CartItemSummary[];
  itemCount: number;
  totalAmountLkr: number;
}

export type CartDocument = NonNullable<Awaited<ReturnType<typeof Cart.findOne>>>;
type CartItemSubdoc = CartDocument['items'][number];

export function ensureItemShares(item: CartItemSubdoc, fallbackCustomerId: mongoose.Types.ObjectId) {
  if (item.shares.length > 0) return;
  const owner = item.addedByCustomerId ?? fallbackCustomerId;
  if (item.quantity > 0) {
    item.shares.push({ customerId: owner, quantity: item.quantity });
  }
}

export function addShare(item: CartItemSubdoc, customerId: mongoose.Types.ObjectId, delta: number) {
  if (delta <= 0) return;
  const existing = item.shares.find((share) => String(share.customerId) === String(customerId));
  if (existing) {
    existing.quantity += delta;
  } else {
    item.shares.push({ customerId, quantity: delta });
  }
}

export function subtractShare(item: CartItemSubdoc, customerId: string, amountToRemove: number) {
  let remaining = amountToRemove;
  if (remaining <= 0) return;

  const ownIndex = item.shares.findIndex((share) => String(share.customerId) === customerId);
  if (ownIndex !== -1) {
    const take = Math.min(item.shares[ownIndex].quantity, remaining);
    item.shares[ownIndex].quantity -= take;
    remaining -= take;
  }

  for (let index = item.shares.length - 1; index >= 0 && remaining > 0; index -= 1) {
    const take = Math.min(item.shares[index].quantity, remaining);
    item.shares[index].quantity -= take;
    remaining -= take;
  }

  for (let index = item.shares.length - 1; index >= 0; index -= 1) {
    if (item.shares[index].quantity <= 0) {
      item.shares.splice(index, 1);
    }
  }
}

export function formatCart(cart: CartDocument): CartSummary {
  const namesByCustomerId = new Map<string, string>();
  const orderedTotalsByCustomerId = new Map<string, number>();

  for (const participant of cart.participants) {
    if (participant.customerId) {
      const id = String(participant.customerId);
      namesByCustomerId.set(id, participant.displayName);
      orderedTotalsByCustomerId.set(id, 0);
    }
  }

  const hostId = cart.hostCustomerId ? String(cart.hostCustomerId) : null;
  let itemCount = 0;
  let totalAmountLkr = 0;

  const items: CartItemSummary[] = cart.items.map((item) => {
    const lineTotalLkr = item.unitPriceLkr * item.quantity;
    itemCount += item.quantity;
    totalAmountLkr += lineTotalLkr;
    const addedByCustomerId = item.addedByCustomerId ? String(item.addedByCustomerId) : null;

    const rawShares =
      item.shares.length > 0
        ? item.shares.map((share) => ({ customerId: String(share.customerId), quantity: share.quantity }))
        : addedByCustomerId
          ? [{ customerId: addedByCustomerId, quantity: item.quantity }]
          : hostId
            ? [{ customerId: hostId, quantity: item.quantity }]
            : [];

    const shares: CartItemShareSummary[] = rawShares.map((share) => {
      const amountLkr = share.quantity * item.unitPriceLkr;
      orderedTotalsByCustomerId.set(
        share.customerId,
        (orderedTotalsByCustomerId.get(share.customerId) ?? 0) + amountLkr,
      );
      return {
        customerId: share.customerId,
        name: namesByCustomerId.get(share.customerId) ?? 'Guest',
        quantity: share.quantity,
        amountLkr,
      };
    });

    return {
      id: String(item._id),
      menuItemId: item.menuItemId ? String(item.menuItemId) : null,
      name: item.name,
      unitPriceLkr: item.unitPriceLkr,
      quantity: item.quantity,
      lineTotalLkr,
      addedByCustomerId,
      addedByName: addedByCustomerId ? (namesByCustomerId.get(addedByCustomerId) ?? null) : null,
      shares,
    };
  });

  const participants: CartParticipantSummary[] = cart.participants.flatMap((participant) => {
    if (!participant.customerId) return [];
    const id = String(participant.customerId);
    return [
      {
        customerId: id,
        name: participant.displayName,
        isHost: participant.isHost,
        orderedAmountLkr: orderedTotalsByCustomerId.get(id) ?? 0,
      },
    ];
  });

  return {
    id: cart.id,
    currentRound: cart.currentRound,
    status: cart.status,
    participants,
    items,
    itemCount,
    totalAmountLkr,
  };
}

async function requireParticipantCart(qrToken: string, customerId: string, session?: mongoose.ClientSession) {
  const table = await findTableByQrToken(qrToken);
  const visitQuery = TableVisit.findOne({ _id: table.activeVisitId ?? null, status: 'seated' });
  const visit = await (session ? visitQuery.session(session) : visitQuery).exec();
  if (!visit) throw new HttpError(409, 'NO_SESSION_HERE');

  const cartQuery = Cart.findOne({ visitId: visit._id, 'participants.customerId': customerId });
  const cart = await (session ? cartQuery.session(session) : cartQuery).exec();
  if (!cart) throw new HttpError(403, 'NOT_IN_TABLE_SESSION');

  return { table, visit, cart };
}

function assertCartOpen(cart: CartDocument) {
  if (cart.status === 'in-checkout') throw new HttpError(409, 'CART_IN_CHECKOUT');
  if (cart.status !== 'open') throw new HttpError(409, 'NO_SESSION_HERE');
}

function assertValidObjectId(id: string) {
  if (!mongoose.isValidObjectId(id)) {
    throw new HttpError(400, 'INVALID_INPUT');
  }
}

export async function getCart(qrToken: string, customerId: string): Promise<CartSummary> {
  const { cart } = await requireParticipantCart(qrToken, customerId);
  return formatCart(cart);
}

export async function addCartItem(
  qrToken: string,
  customerId: string,
  input: { menuItemId: string; quantity: number },
): Promise<CartSummary> {
  const menuItem = await MenuItem.findById(input.menuItemId).exec();
  if (!menuItem) throw new HttpError(404, 'MENU_ITEM_NOT_FOUND');
  if (!menuItem.isAvailable) throw new HttpError(409, 'MENU_ITEM_UNAVAILABLE');

  const { tableId, cart } = await retryOnWriteConflict(() =>
    mongoose.connection.transaction(async (transaction) => {
      const { table, cart: current } = await requireParticipantCart(qrToken, customerId, transaction);
      assertCartOpen(current);

      const customerObjectId = new mongoose.Types.ObjectId(customerId);
      const existing = current.items.find((item) => item.menuItemId && String(item.menuItemId) === menuItem.id);
      if (existing) {
        const nextQuantity = existing.quantity + input.quantity;
        if (nextQuantity > MAX_ITEM_QUANTITY) throw new HttpError(400, 'MAX_ITEM_QUANTITY');
        ensureItemShares(existing, customerObjectId);
        existing.quantity = nextQuantity;
        existing.name = menuItem.name;
        existing.unitPriceLkr = menuItem.priceLkr;
        addShare(existing, customerObjectId, input.quantity);
      } else {
        current.items.push({
          menuItemId: menuItem._id,
          name: menuItem.name,
          unitPriceLkr: menuItem.priceLkr,
          quantity: input.quantity,
          addedByCustomerId: customerObjectId,
          shares: [{ customerId: customerObjectId, quantity: input.quantity }],
        });
      }

      await current.save({ session: transaction });
      return { tableId: table.id, cart: current };
    }),
  );

  notifyCartUpdated(cart.participants);
  notifyTableChanged(tableId);
  return formatCart(cart);
}

export async function updateCartItemQuantity(
  qrToken: string,
  customerId: string,
  itemId: string,
  quantity: number,
): Promise<CartSummary> {
  assertValidObjectId(itemId);

  const { tableId, cart } = await retryOnWriteConflict(() =>
    mongoose.connection.transaction(async (transaction) => {
      const { table, cart: current } = await requireParticipantCart(qrToken, customerId, transaction);
      assertCartOpen(current);

      const item = current.items.id(itemId);
      if (!item) throw new HttpError(404, 'CART_ITEM_NOT_FOUND');

      if (quantity === 0) {
        item.deleteOne();
      } else {
        const customerObjectId = new mongoose.Types.ObjectId(customerId);
        ensureItemShares(item, customerObjectId);
        const delta = quantity - item.quantity;
        if (delta > 0) {
          addShare(item, customerObjectId, delta);
        } else if (delta < 0) {
          subtractShare(item, customerId, -delta);
        }
        item.quantity = quantity;
      }

      await current.save({ session: transaction });
      return { tableId: table.id, cart: current };
    }),
  );

  notifyCartUpdated(cart.participants);
  notifyTableChanged(tableId);
  return formatCart(cart);
}

export async function removeCartItem(qrToken: string, customerId: string, itemId: string): Promise<CartSummary> {
  assertValidObjectId(itemId);

  const { tableId, cart } = await retryOnWriteConflict(() =>
    mongoose.connection.transaction(async (transaction) => {
      const { table, cart: current } = await requireParticipantCart(qrToken, customerId, transaction);
      assertCartOpen(current);

      const item = current.items.id(itemId);
      if (!item) throw new HttpError(404, 'CART_ITEM_NOT_FOUND');

      item.deleteOne();
      await current.save({ session: transaction });
      return { tableId: table.id, cart: current };
    }),
  );

  notifyCartUpdated(cart.participants);
  notifyTableChanged(tableId);
  return formatCart(cart);
}

export async function clearCart(qrToken: string, customerId: string): Promise<CartSummary> {
  const { tableId, cart } = await retryOnWriteConflict(() =>
    mongoose.connection.transaction(async (transaction) => {
      const { table, cart: current } = await requireParticipantCart(qrToken, customerId, transaction);
      assertCartOpen(current);

      current.items.splice(0, current.items.length);
      await current.save({ session: transaction });
      return { tableId: table.id, cart: current };
    }),
  );

  notifyCartUpdated(cart.participants);
  notifyTableChanged(tableId);
  return formatCart(cart);
}
