import { randomBytes, randomInt } from 'node:crypto';
import mongoose from 'mongoose';
import { Cart } from '../model/cart.js';
import { Checkout } from '../model/checkout.js';
import { MenuItem } from '../model/menu.js';
import { Order, type OrderStatus } from '../model/order.js';
import { notifyCartUpdated, notifySessionChanged } from '../sockets/index.js';
import { HttpError } from '../utils/http-error.js';
import { addShare, type CartDocument, type CartSummary, ensureItemShares, formatCart, subtractShare } from './cart.js';

const MAX_ITEM_QUANTITY = 50;

export interface TakeawayReceipt {
  id: string;
  pickupCode: string;
  status: OrderStatus;
  totalAmountLkr: number;
  createdAt: string;
  hostName: string;
  items: Array<{
    menuItemId: string | null;
    name: string;
    quantity: number;
    unitPriceLkr: number;
    lineTotalLkr: number;
  }>;
  participantBreakdown: Array<{
    customerId: string;
    name: string;
    isHost: boolean;
    orderedAmountLkr: number;
  }>;
}

export interface TakeawaySessionDetail {
  code: string;
  status: 'open' | 'in-checkout' | 'closed';
  isHost: boolean;
  hostName: string;
  cart: CartSummary;
  receipt: TakeawayReceipt | null;
}

function generateTakeawayCode() {
  return randomBytes(12).toString('base64url');
}

function generatePickupCode() {
  return `TK-${randomInt(1000, 10_000)}`;
}

function hostNameOf(cart: CartDocument) {
  return cart.participants.find((p) => p.isHost)?.displayName ?? cart.participants[0]?.displayName ?? 'Guest';
}

function formatReceipt(
  order: {
    id: string;
    pickupCode?: string | null;
    status: OrderStatus;
    totalAmountLkr: number;
    createdAt: Date;
    items: Array<{ menuItemId?: unknown; name: string; quantity: number; unitPriceLkr: number }>;
  },
  cart: CartDocument | null,
): TakeawayReceipt {
  const summary = cart ? formatCart(cart) : null;
  return {
    id: order.id,
    pickupCode: order.pickupCode ?? 'TK-0000',
    status: order.status,
    totalAmountLkr: order.totalAmountLkr,
    createdAt: order.createdAt.toISOString(),
    hostName: cart ? hostNameOf(cart) : 'Host',
    items: order.items.map((item) => ({
      menuItemId: item.menuItemId ? String(item.menuItemId) : null,
      name: item.name,
      quantity: item.quantity,
      unitPriceLkr: item.unitPriceLkr,
      lineTotalLkr: item.unitPriceLkr * item.quantity,
    })),
    participantBreakdown: summary?.participants ?? [],
  };
}

async function findTakeawayCart(code: string) {
  const normalized = code.trim();
  if (!normalized || normalized.length > 64) throw new HttpError(404, 'TAKEAWAY_NOT_FOUND');
  const cart = await Cart.findOne({ orderType: 'takeaway', takeawayCode: normalized }).exec();
  if (!cart) throw new HttpError(404, 'TAKEAWAY_NOT_FOUND');
  return cart;
}

export async function getPublicTakeawayOverview(code: string) {
  const cart = await findTakeawayCart(code);
  const itemCount = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  return {
    code: cart.takeawayCode ?? code,
    status: cart.status,
    hostName: hostNameOf(cart),
    participantCount: cart.participants.length,
    itemCount,
  };
}

export async function createTakeawaySession(customer: { id: string; name: string }): Promise<TakeawaySessionDetail> {
  const existingOpen = await Cart.find({
    orderType: 'takeaway',
    status: 'open',
    hostCustomerId: customer.id,
  }).exec();

  if (existingOpen.length > 0) {
    await Cart.deleteMany({ _id: { $in: existingOpen.map((c) => c._id) } }).exec();
    for (const old of existingOpen) {
      notifySessionChanged(old.participants);
    }
  }

  const code = generateTakeawayCode();
  const now = new Date();
  const cart = await Cart.create({
    orderType: 'takeaway',
    takeawayCode: code,
    visitId: new mongoose.Types.ObjectId(),
    tableId: null,
    hostCustomerId: customer.id,
    currentRound: 1,
    status: 'open',
    participants: [{ customerId: customer.id, displayName: customer.name, isHost: true, joinedAt: now }],
    items: [],
    activeCheckoutId: null,
  });

  return {
    code,
    status: cart.status,
    isHost: true,
    hostName: customer.name,
    cart: formatCart(cart),
    receipt: null,
  };
}

export async function getOrJoinTakeawaySession(
  code: string,
  customer: { id: string; name: string },
): Promise<TakeawaySessionDetail> {
  let cart = await findTakeawayCart(code);
  const alreadyJoined = cart.participants.some((p) => String(p.customerId) === customer.id);

  if (!alreadyJoined && cart.status === 'open') {
    const updated = await Cart.findOneAndUpdate(
      { _id: cart._id, status: 'open', 'participants.customerId': { $ne: customer.id } },
      {
        $push: {
          participants: { customerId: customer.id, displayName: customer.name, isHost: false, joinedAt: new Date() },
        },
      },
      { returnDocument: 'after' },
    ).exec();
    if (updated) {
      cart = updated;
      notifySessionChanged(cart.participants);
      notifyCartUpdated(cart.participants);
    }
  } else if (!alreadyJoined && cart.status === 'closed') {
    throw new HttpError(403, 'NOT_IN_TAKEAWAY_SESSION');
  }

  let receipt: TakeawayReceipt | null = null;
  if (cart.status === 'closed') {
    const order = await Order.findOne({ visitId: cart.visitId, orderType: 'takeaway' }).exec();
    if (order) receipt = formatReceipt(order, cart);
  }

  return {
    code: cart.takeawayCode ?? code,
    status: cart.status,
    isHost: String(cart.hostCustomerId) === customer.id,
    hostName: hostNameOf(cart),
    cart: formatCart(cart),
    receipt,
  };
}

async function requireTakeawayParticipantCart(code: string, customerId: string) {
  const cart = await findTakeawayCart(code);
  const isParticipant = cart.participants.some((p) => String(p.customerId) === customerId);
  if (!isParticipant) throw new HttpError(403, 'NOT_IN_TAKEAWAY_SESSION');
  return cart;
}

function assertTakeawayOpen(cart: CartDocument) {
  if (cart.status !== 'open') throw new HttpError(409, 'TAKEAWAY_ALREADY_PAID');
}

export async function addTakeawayCartItem(
  code: string,
  customerId: string,
  input: { menuItemId: string; quantity: number },
): Promise<CartSummary> {
  const cart = await requireTakeawayParticipantCart(code, customerId);
  assertTakeawayOpen(cart);

  const menuItem = await MenuItem.findById(input.menuItemId).exec();
  if (!menuItem) throw new HttpError(404, 'MENU_ITEM_NOT_FOUND');
  if (!menuItem.isAvailable) throw new HttpError(409, 'MENU_ITEM_UNAVAILABLE');

  const customerObjectId = new mongoose.Types.ObjectId(customerId);
  const existing = cart.items.find((item) => item.menuItemId && String(item.menuItemId) === menuItem.id);
  if (existing) {
    const nextQuantity = existing.quantity + input.quantity;
    if (nextQuantity > MAX_ITEM_QUANTITY) throw new HttpError(400, 'MAX_ITEM_QUANTITY');
    ensureItemShares(existing, customerObjectId);
    existing.quantity = nextQuantity;
    existing.name = menuItem.name;
    existing.unitPriceLkr = menuItem.priceLkr;
    addShare(existing, customerObjectId, input.quantity);
  } else {
    cart.items.push({
      menuItemId: menuItem._id,
      name: menuItem.name,
      unitPriceLkr: menuItem.priceLkr,
      quantity: input.quantity,
      addedByCustomerId: customerObjectId,
      shares: [{ customerId: customerObjectId, quantity: input.quantity }],
    });
  }

  await cart.save();
  notifyCartUpdated(cart.participants);
  return formatCart(cart);
}

export async function updateTakeawayCartItem(
  code: string,
  customerId: string,
  itemId: string,
  quantity: number,
): Promise<CartSummary> {
  if (!mongoose.isValidObjectId(itemId)) throw new HttpError(400, 'INVALID_INPUT');
  const cart = await requireTakeawayParticipantCart(code, customerId);
  assertTakeawayOpen(cart);

  const item = cart.items.id(itemId);
  if (!item) throw new HttpError(404, 'CART_ITEM_NOT_FOUND');

  if (quantity === 0) {
    item.deleteOne();
  } else {
    const customerObjectId = new mongoose.Types.ObjectId(customerId);
    ensureItemShares(item, customerObjectId);
    const delta = quantity - item.quantity;
    if (delta > 0) addShare(item, customerObjectId, delta);
    else if (delta < 0) subtractShare(item, customerId, -delta);
    item.quantity = quantity;
  }

  await cart.save();
  notifyCartUpdated(cart.participants);
  return formatCart(cart);
}

export async function removeTakeawayCartItem(code: string, customerId: string, itemId: string): Promise<CartSummary> {
  if (!mongoose.isValidObjectId(itemId)) throw new HttpError(400, 'INVALID_INPUT');
  const cart = await requireTakeawayParticipantCart(code, customerId);
  assertTakeawayOpen(cart);

  const item = cart.items.id(itemId);
  if (!item) throw new HttpError(404, 'CART_ITEM_NOT_FOUND');

  item.deleteOne();
  await cart.save();
  notifyCartUpdated(cart.participants);
  return formatCart(cart);
}

export async function clearTakeawayCart(code: string, customerId: string): Promise<CartSummary> {
  const cart = await requireTakeawayParticipantCart(code, customerId);
  assertTakeawayOpen(cart);

  cart.items.splice(0, cart.items.length);
  await cart.save();
  notifyCartUpdated(cart.participants);
  return formatCart(cart);
}

export async function payTakeawayOrder(code: string, customerId: string): Promise<TakeawayReceipt> {
  const cart = await requireTakeawayParticipantCart(code, customerId);
  if (String(cart.hostCustomerId) !== customerId) throw new HttpError(403, 'HOST_ONLY');

  if (cart.status === 'closed') {
    const existing = await Order.findOne({ visitId: cart.visitId, orderType: 'takeaway' }).exec();
    if (existing) return formatReceipt(existing, cart);
  }

  if (cart.status !== 'open') throw new HttpError(409, 'TAKEAWAY_ALREADY_PAID');
  if (cart.items.length === 0) throw new HttpError(400, 'EMPTY_CART');

  const totalAmountLkr = cart.items.reduce((sum, item) => sum + item.unitPriceLkr * item.quantity, 0);
  const hostObjId = new mongoose.Types.ObjectId(customerId);
  const participantCustomerIds = cart.participants
    .map((p) => p.customerId)
    .filter((id): id is mongoose.Types.ObjectId => Boolean(id));

  const order = await mongoose.connection.transaction(async (transaction) => {
    const openCart = await Cart.findOne({ _id: cart._id, status: 'open' }).session(transaction).exec();
    if (!openCart) {
      const existingOrder = await Order.findOne({ visitId: cart.visitId, orderType: 'takeaway' })
        .session(transaction)
        .exec();
      if (existingOrder) return existingOrder;
      throw new HttpError(409, 'TAKEAWAY_ALREADY_PAID');
    }

    const checkoutItems = openCart.items.map((item) => ({
      menuItemId: item.menuItemId ?? null,
      name: item.name,
      unitPriceLkr: item.unitPriceLkr,
      quantity: item.quantity,
      addedByCustomerId: item.addedByCustomerId ?? null,
    }));

    const [checkout] = await Checkout.create(
      [
        {
          cartId: openCart._id,
          visitId: openCart.visitId,
          tableId: null,
          round: 1,
          status: 'paid',
          splitMode: 'fixed-amount',
          totalAmountLkr,
          paidAmountLkr: totalAmountLkr,
          remainingAmountLkr: 0,
          items: checkoutItems,
          allocations: [{ customerId: hostObjId, percentage: 100, assignedAmountLkr: totalAmountLkr, isPaid: true }],
          queueState: null,
          contributions: [
            { customerId: hostObjId, amountLkr: totalAmountLkr, type: 'member-share', paidAt: new Date() },
          ],
        },
      ],
      { session: transaction },
    );

    const orderItems = openCart.items.map((item) => {
      if (!item.menuItemId) throw new HttpError(409, 'INVALID_ORDER_ITEM');
      return {
        menuItemId: item.menuItemId,
        name: item.name,
        quantity: item.quantity,
        unitPriceLkr: item.unitPriceLkr,
      };
    });

    const [createdOrder] = await Order.create(
      [
        {
          orderType: 'takeaway',
          pickupCode: generatePickupCode(),
          checkoutId: checkout._id,
          visitId: openCart.visitId,
          tableId: null,
          tableLabel: 'Takeaway',
          hall: 'Takeaway',
          round: 1,
          participantCustomerIds,
          items: orderItems,
          totalAmountLkr,
          status: 'received',
        },
      ],
      { session: transaction },
    );

    openCart.status = 'closed';
    openCart.activeCheckoutId = checkout._id;
    await openCart.save({ session: transaction });

    return createdOrder;
  });

  notifyCartUpdated(cart.participants);
  notifySessionChanged(cart.participants);
  return formatReceipt(order, cart);
}

export async function listMyTakeaways(customerId: string) {
  const [openCarts, paidOrders] = await Promise.all([
    Cart.find({ orderType: 'takeaway', status: 'open', 'participants.customerId': customerId })
      .sort({ updatedAt: -1 })
      .exec(),
    Order.find({ orderType: 'takeaway', participantCustomerIds: customerId }).sort({ createdAt: -1 }).limit(20).exec(),
  ]);

  const paidCarts = await Cart.find({
    orderType: 'takeaway',
    visitId: { $in: paidOrders.map((o) => o.visitId) },
  }).exec();
  const cartByVisitId = new Map(paidCarts.map((c) => [String(c.visitId), c]));

  return {
    activeSessions: openCarts.map((cart) => {
      const summary = formatCart(cart);
      return {
        code: cart.takeawayCode ?? '',
        isHost: String(cart.hostCustomerId) === customerId,
        hostName: hostNameOf(cart),
        participantCount: cart.participants.length,
        itemCount: summary.itemCount,
        totalAmountLkr: summary.totalAmountLkr,
        updatedAt: cart.updatedAt.toISOString(),
      };
    }),
    orders: paidOrders.map((order) => formatReceipt(order, cartByVisitId.get(String(order.visitId)) ?? null)),
  };
}

export async function deleteTakeawaySession(code: string, customerId: string): Promise<void> {
  const cart = await requireTakeawayParticipantCart(code, customerId);
  assertTakeawayOpen(cart);

  if (String(cart.hostCustomerId) === customerId) {
    const participants = cart.participants;
    await Cart.deleteOne({ _id: cart._id, status: 'open' }).exec();
    notifySessionChanged(participants);
    return;
  }

  const updated = await Cart.findOneAndUpdate(
    { _id: cart._id, status: 'open' },
    { $pull: { participants: { customerId: new mongoose.Types.ObjectId(customerId) } } },
    { returnDocument: 'after' },
  ).exec();
  if (updated) {
    notifySessionChanged(updated.participants);
    notifyCartUpdated(updated.participants);
  }
}

export async function removeTakeawayOrderFromHistory(orderId: string, customerId: string): Promise<void> {
  if (!mongoose.isValidObjectId(orderId)) throw new HttpError(400, 'INVALID_INPUT');
  const result = await Order.updateOne(
    { _id: orderId, orderType: 'takeaway', participantCustomerIds: customerId },
    { $pull: { participantCustomerIds: new mongoose.Types.ObjectId(customerId) } },
  ).exec();
  if (result.matchedCount === 0) throw new HttpError(404, 'TAKEAWAY_NOT_FOUND');
}
