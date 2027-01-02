import mongoose, { type ClientSession } from 'mongoose';
import { Cart } from '../model/cart.js';
import { Checkout, type CheckoutStatus, type ContributionType, type SplitMode } from '../model/checkout.js';
import { DiningTable, TableVisit } from '../model/dining.js';
import { Order, type OrderStatus } from '../model/order.js';
import { notifyCartUpdated, notifyCheckoutUpdated, notifyTableChanged } from '../sockets/index.js';
import { HttpError } from '../utils/http-error.js';
import { retryOnWriteConflict } from '../utils/mongo-retry.js';
import type { RestartQueueInput, StartCheckoutInput } from '../validators/checkout.js';
import { type CartSummary, formatCart } from './cart.js';
import { findTableByQrToken } from './qr.js';
import { getRestaurantSettings } from './settings.js';

const queueTimers = new Map<string, NodeJS.Timeout>();

async function getFreeSplitTurnSeconds() {
  const settings = await getRestaurantSettings();
  return settings.freeSplitTurnSeconds || 30;
}

type CartDocument = NonNullable<Awaited<ReturnType<typeof Cart.findOne>>>;
type CheckoutDocument = NonNullable<Awaited<ReturnType<typeof Checkout.findOne>>>;

export interface CheckoutSummary {
  id: string;
  round: number;
  status: CheckoutStatus;
  splitMode: SplitMode;
  totalAmountLkr: number;
  paidAmountLkr: number;
  remainingAmountLkr: number;
  items: Array<{
    menuItemId: string | null;
    name: string;
    unitPriceLkr: number;
    quantity: number;
    lineTotalLkr: number;
  }>;
  allocations: Array<{
    customerId: string;
    name: string;
    percentage: number | null;
    assignedAmountLkr: number;
    isPaid: boolean;
  }>;
  queueState: {
    turnOrder: Array<{ customerId: string; name: string }>;
    currentTurnIndex: number;
    activeCustomerId: string | null;
    activeCustomerName: string | null;
    turnExpiresAt: string | null;
    isQueueFinished: boolean;
  } | null;
  contributions: Array<{
    customerId: string;
    name: string;
    amountLkr: number;
    type: ContributionType;
    paidAt: string;
  }>;
  order: {
    id: string;
    round: number;
    status: OrderStatus;
    totalAmountLkr: number;
    createdAt: string;
  } | null;
}

export function clearQueueTimer(checkoutId: string) {
  const existing = queueTimers.get(checkoutId);
  if (existing) {
    clearTimeout(existing);
    queueTimers.delete(checkoutId);
  }
}

export function clearAllQueueTimers() {
  for (const timer of queueTimers.values()) clearTimeout(timer);
  queueTimers.clear();
}

function scheduleQueueTurnTimeout(checkoutId: string, expiresAt: Date) {
  clearQueueTimer(checkoutId);
  const delayMs = Math.max(250, expiresAt.getTime() - Date.now() + 150);
  const timer = setTimeout(() => {
    queueTimers.delete(checkoutId);
    void advanceExpiredQueueTurn(checkoutId).catch(() => {});
  }, delayMs);
  timer.unref();
  queueTimers.set(checkoutId, timer);
}

function participantNameMap(cart: CartDocument) {
  const names = new Map<string, string>();
  for (const p of cart.participants) {
    if (p.customerId) names.set(String(p.customerId), p.displayName);
  }
  return names;
}

function formatCheckout(
  checkout: CheckoutDocument,
  cart: CartDocument,
  order: { id: string; round: number; status: OrderStatus; totalAmountLkr: number; createdAt: Date } | null,
): CheckoutSummary {
  const names = participantNameMap(cart);
  const nameOf = (id: unknown) => names.get(String(id)) ?? 'Guest';

  return {
    id: checkout.id,
    round: checkout.round,
    status: checkout.status,
    splitMode: checkout.splitMode,
    totalAmountLkr: checkout.totalAmountLkr,
    paidAmountLkr: checkout.paidAmountLkr,
    remainingAmountLkr: checkout.remainingAmountLkr,
    items: checkout.items.map((item) => ({
      menuItemId: item.menuItemId ? String(item.menuItemId) : null,
      name: item.name,
      unitPriceLkr: item.unitPriceLkr,
      quantity: item.quantity,
      lineTotalLkr: item.unitPriceLkr * item.quantity,
    })),
    allocations: checkout.allocations.map((alloc) => ({
      customerId: String(alloc.customerId),
      name: nameOf(alloc.customerId),
      percentage: alloc.percentage ?? null,
      assignedAmountLkr: alloc.assignedAmountLkr,
      isPaid: alloc.isPaid,
    })),
    queueState: checkout.queueState
      ? {
          turnOrder: checkout.queueState.turnOrderCustomerIds.map((id) => ({
            customerId: String(id),
            name: nameOf(id),
          })),
          currentTurnIndex: checkout.queueState.currentTurnIndex,
          activeCustomerId: checkout.queueState.activeCustomerId ? String(checkout.queueState.activeCustomerId) : null,
          activeCustomerName: checkout.queueState.activeCustomerId
            ? nameOf(checkout.queueState.activeCustomerId)
            : null,
          turnExpiresAt: checkout.queueState.turnExpiresAt ? checkout.queueState.turnExpiresAt.toISOString() : null,
          isQueueFinished: checkout.queueState.isQueueFinished,
        }
      : null,
    contributions: checkout.contributions.map((entry) => ({
      customerId: String(entry.customerId),
      name: nameOf(entry.customerId),
      amountLkr: entry.amountLkr,
      type: entry.type,
      paidAt: entry.paidAt.toISOString(),
    })),
    order: order
      ? {
          id: order.id,
          round: order.round,
          status: order.status,
          totalAmountLkr: order.totalAmountLkr,
          createdAt: order.createdAt.toISOString(),
        }
      : null,
  };
}

async function requireParticipantContext(qrToken: string, customerId: string) {
  const table = await findTableByQrToken(qrToken);
  const visit = await TableVisit.findOne({ _id: table.activeVisitId ?? null, status: 'seated' }).exec();
  if (!visit) throw new HttpError(409, 'NO_SESSION_HERE');

  const cart = await Cart.findOne({ visitId: visit._id, 'participants.customerId': customerId }).exec();
  if (!cart) throw new HttpError(403, 'NOT_IN_TABLE_SESSION');

  const isHost = String(visit.hostCustomerId) === customerId;
  return { table, visit, cart, isHost };
}

async function dispatchOrderForCheckout(
  checkout: CheckoutDocument,
  cart: CartDocument,
  table: { _id: mongoose.Types.ObjectId; label: string; hall: string },
  transaction: ClientSession,
) {
  const existing = await Order.findOne({ checkoutId: checkout._id }).session(transaction).exec();
  if (existing) return existing;

  const participantCustomerIds = cart.participants
    .map((participant) => participant.customerId)
    .filter((id): id is mongoose.Types.ObjectId => Boolean(id));

  const orderItems = checkout.items.map((item) => {
    if (!item.menuItemId) throw new HttpError(409, 'INVALID_ORDER_ITEM');
    return {
      menuItemId: item.menuItemId,
      name: item.name,
      quantity: item.quantity,
      unitPriceLkr: item.unitPriceLkr,
    };
  });

  const [created] = await Order.create(
    [
      {
        checkoutId: checkout._id,
        visitId: checkout.visitId,
        tableId: table._id,
        tableLabel: table.label,
        hall: table.hall,
        round: checkout.round,
        participantCustomerIds,
        items: orderItems,
        totalAmountLkr: checkout.totalAmountLkr,
        status: 'received',
      },
    ],
    { session: transaction },
  );

  return created;
}

async function advanceExpiredQueueTurn(checkoutId: string, now = new Date()): Promise<boolean> {
  const checkout = await Checkout.findById(checkoutId).exec();
  if (!checkout || checkout.status !== 'paying' || checkout.splitMode !== 'free-queue' || !checkout.queueState) {
    clearQueueTimer(checkoutId);
    return false;
  }

  const queue = checkout.queueState;
  if (queue.isQueueFinished || !queue.activeCustomerId || !queue.turnExpiresAt || queue.turnExpiresAt > now) {
    return false;
  }

  let advanced = false;
  const turnSeconds = await getFreeSplitTurnSeconds();
  while (!queue.isQueueFinished && queue.activeCustomerId && queue.turnExpiresAt && queue.turnExpiresAt <= now) {
    const skippedCustomerId = queue.activeCustomerId;
    checkout.contributions.push({
      customerId: skippedCustomerId,
      amountLkr: 0,
      type: 'member-share',
      paidAt: now,
    });

    queue.currentTurnIndex += 1;
    if (queue.currentTurnIndex >= queue.turnOrderCustomerIds.length) {
      queue.isQueueFinished = true;
      queue.activeCustomerId = null;
      queue.turnExpiresAt = null;
    } else {
      queue.activeCustomerId = queue.turnOrderCustomerIds[queue.currentTurnIndex];
      queue.turnExpiresAt = new Date(now.getTime() + turnSeconds * 1000);
    }
    advanced = true;
  }

  if (!advanced) return false;

  await checkout.save();
  if (!queue.isQueueFinished && queue.turnExpiresAt) {
    scheduleQueueTurnTimeout(checkout.id, queue.turnExpiresAt);
  } else {
    clearQueueTimer(checkout.id);
  }

  const cart = await Cart.findById(checkout.cartId).exec();
  if (cart) {
    notifyCheckoutUpdated(cart.participants);
    notifyTableChanged(String(cart.tableId));
  }
  return true;
}

export async function handleCustomerSocketDisconnect(customerId: string) {
  if (!mongoose.isValidObjectId(customerId)) return;
  const activeCheckouts = await Checkout.find({
    status: 'paying',
    splitMode: 'free-queue',
    'queueState.isQueueFinished': false,
    'queueState.activeCustomerId': customerId,
  }).exec();

  const turnSeconds = await getFreeSplitTurnSeconds();
  for (const checkout of activeCheckouts) {
    const queue = checkout.queueState;
    if (!queue || queue.isQueueFinished || String(queue.activeCustomerId) !== customerId) continue;

    const now = new Date();
    checkout.contributions.push({
      customerId: new mongoose.Types.ObjectId(customerId),
      amountLkr: 0,
      type: 'member-share',
      paidAt: now,
    });

    queue.currentTurnIndex += 1;
    if (queue.currentTurnIndex >= queue.turnOrderCustomerIds.length) {
      queue.isQueueFinished = true;
      queue.activeCustomerId = null;
      queue.turnExpiresAt = null;
      clearQueueTimer(checkout.id);
    } else {
      queue.activeCustomerId = queue.turnOrderCustomerIds[queue.currentTurnIndex];
      queue.turnExpiresAt = new Date(now.getTime() + turnSeconds * 1000);
      scheduleQueueTurnTimeout(checkout.id, queue.turnExpiresAt);
    }

    await checkout.save();
    const cart = await Cart.findById(checkout.cartId).exec();
    if (cart) {
      notifyCheckoutUpdated(cart.participants);
      notifyTableChanged(String(cart.tableId));
    }
  }
}

export async function getActiveCheckout(qrToken: string, customerId: string): Promise<CheckoutSummary | null> {
  const { cart } = await requireParticipantContext(qrToken, customerId);
  if (!cart.activeCheckoutId) return null;

  await advanceExpiredQueueTurn(String(cart.activeCheckoutId));

  const checkout = await Checkout.findById(cart.activeCheckoutId).exec();
  if (!checkout || checkout.status === 'cancelled') return null;

  const order = checkout.status === 'paid' ? await Order.findOne({ checkoutId: checkout._id }).exec() : null;
  return formatCheckout(checkout, cart, order);
}

export async function lockCartForCheckout(qrToken: string, customerId: string): Promise<CartSummary> {
  const { table, cart: initialCart, isHost } = await requireParticipantContext(qrToken, customerId);
  if (!isHost) throw new HttpError(403, 'HOST_ONLY');

  const locked = await retryOnWriteConflict(() =>
    mongoose.connection.transaction(async (transaction) => {
      const current = await Cart.findById(initialCart._id).session(transaction).exec();
      if (!current || current.status === 'closed') throw new HttpError(409, 'NO_SESSION_HERE');
      if (current.activeCheckoutId) throw new HttpError(409, 'CART_IN_CHECKOUT');
      if (current.items.length === 0) throw new HttpError(400, 'EMPTY_CART');

      if (current.status !== 'in-checkout') {
        current.status = 'in-checkout';
        await current.save({ session: transaction });
      }
      return current;
    }),
  );

  notifyCartUpdated(locked.participants);
  notifyTableChanged(table.id);
  return formatCart(locked);
}

export async function unlockCartForCheckout(qrToken: string, customerId: string): Promise<CartSummary> {
  const { table, cart: initialCart, isHost } = await requireParticipantContext(qrToken, customerId);
  if (!isHost) throw new HttpError(403, 'HOST_ONLY');

  const unlocked = await retryOnWriteConflict(() =>
    mongoose.connection.transaction(async (transaction) => {
      const current = await Cart.findById(initialCart._id).session(transaction).exec();
      if (!current || current.status === 'closed') throw new HttpError(409, 'NO_SESSION_HERE');
      if (current.activeCheckoutId) throw new HttpError(409, 'CART_IN_CHECKOUT');

      if (current.status === 'in-checkout') {
        current.status = 'open';
        await current.save({ session: transaction });
      }
      return current;
    }),
  );

  notifyCartUpdated(unlocked.participants);
  notifyTableChanged(table.id);
  return formatCart(unlocked);
}

export async function startCheckout(
  qrToken: string,
  customerId: string,
  input: StartCheckoutInput,
): Promise<CheckoutSummary> {
  const { table, visit, cart: initialCart, isHost } = await requireParticipantContext(qrToken, customerId);
  if (!isHost) throw new HttpError(403, 'HOST_ONLY');

  const { checkout, order, lockedCart } = await retryOnWriteConflict(() =>
    mongoose.connection.transaction(async (transaction) => {
      const lockedCart = await Cart.findOne({
        _id: initialCart._id,
        status: { $in: ['open', 'in-checkout'] },
        activeCheckoutId: null,
      })
        .session(transaction)
        .exec();
      if (!lockedCart) throw new HttpError(409, 'CART_IN_CHECKOUT');
      if (lockedCart.items.length === 0) throw new HttpError(400, 'EMPTY_CART');

      const participantIds = lockedCart.participants
        .map((p) => (p.customerId ? String(p.customerId) : null))
        .filter((id): id is string => Boolean(id));
      if (participantIds.length === 0) throw new HttpError(409, 'NO_SESSION_HERE');

      const participantSet = new Set(participantIds);
      const totalAmountLkr = lockedCart.items.reduce((sum, item) => sum + item.unitPriceLkr * item.quantity, 0);

      let allocations: Array<{
        customerId: mongoose.Types.ObjectId;
        percentage: number | null;
        assignedAmountLkr: number;
        isPaid: boolean;
      }> = [];

      let queueState: {
        turnOrderCustomerIds: mongoose.Types.ObjectId[];
        currentTurnIndex: number;
        activeCustomerId: mongoose.Types.ObjectId | null;
        turnExpiresAt: Date | null;
        isQueueFinished: boolean;
      } | null = null;

      if (input.splitMode === 'percentage') {
        const seen = new Set<string>();
        let pctSum = 0;
        for (const entry of input.allocations) {
          if (!participantSet.has(entry.customerId) || seen.has(entry.customerId)) {
            throw new HttpError(400, 'INVALID_SPLIT_ALLOCATIONS');
          }
          seen.add(entry.customerId);
          pctSum += entry.percentage;
        }
        if (seen.size !== participantSet.size || Math.abs(pctSum - 100) > 0.01) {
          throw new HttpError(400, 'SPLIT_PERCENTAGE_MUST_EQUAL_100');
        }

        const computed = input.allocations.map((entry) => ({
          customerId: entry.customerId,
          percentage: entry.percentage,
          assignedAmountLkr: Math.round((totalAmountLkr * entry.percentage) / 100),
        }));
        const allocatedSum = computed.reduce((sum, item) => sum + item.assignedAmountLkr, 0);
        const diff = totalAmountLkr - allocatedSum;
        if (diff !== 0) {
          const target =
            computed.find((item) => item.customerId === customerId && item.assignedAmountLkr + diff >= 0) ??
            computed.find((item) => item.assignedAmountLkr + diff >= 0) ??
            computed[0];
          if (target) target.assignedAmountLkr += diff;
        }

        allocations = computed.map((item) => ({
          customerId: new mongoose.Types.ObjectId(item.customerId),
          percentage: item.percentage,
          assignedAmountLkr: item.assignedAmountLkr,
          isPaid: item.assignedAmountLkr === 0,
        }));
      } else if (input.splitMode === 'fixed-amount') {
        const seen = new Set<string>();
        let amountSum = 0;
        for (const entry of input.allocations) {
          if (!participantSet.has(entry.customerId) || seen.has(entry.customerId)) {
            throw new HttpError(400, 'INVALID_SPLIT_ALLOCATIONS');
          }
          seen.add(entry.customerId);
          amountSum += entry.assignedAmountLkr;
        }
        if (seen.size !== participantSet.size || amountSum !== totalAmountLkr) {
          throw new HttpError(400, 'SPLIT_AMOUNT_MUST_EQUAL_TOTAL');
        }

        allocations = input.allocations.map((entry) => ({
          customerId: new mongoose.Types.ObjectId(entry.customerId),
          percentage: null,
          assignedAmountLkr: entry.assignedAmountLkr,
          isPaid: entry.assignedAmountLkr === 0,
        }));
      } else {
        let selectedIds: string[];
        if (input.participantCustomerIds && input.participantCustomerIds.length > 0) {
          selectedIds = [...new Set(input.participantCustomerIds)];
          if (selectedIds.some((id) => !participantSet.has(id))) {
            throw new HttpError(400, 'INVALID_SPLIT_ALLOCATIONS');
          }
        } else {
          selectedIds = [
            ...participantIds.filter((id) => id !== customerId),
            ...participantIds.filter((id) => id === customerId),
          ];
        }
        const ordered = selectedIds.map((id) => new mongoose.Types.ObjectId(id));

        queueState = {
          turnOrderCustomerIds: ordered,
          currentTurnIndex: 0,
          activeCustomerId: ordered[0] ?? null,
          turnExpiresAt: null,
          isQueueFinished: ordered.length === 0,
        };
      }

      const checkoutItems = lockedCart.items.map((item) => ({
        menuItemId: item.menuItemId ?? null,
        name: item.name,
        unitPriceLkr: item.unitPriceLkr,
        quantity: item.quantity,
        addedByCustomerId: item.addedByCustomerId ?? null,
      }));

      const [created] = await Checkout.create(
        [
          {
            cartId: lockedCart._id,
            visitId: visit._id,
            tableId: table._id,
            round: lockedCart.currentRound,
            status: totalAmountLkr === 0 ? 'paid' : 'paying',
            splitMode: input.splitMode,
            totalAmountLkr,
            paidAmountLkr: 0,
            remainingAmountLkr: totalAmountLkr,
            items: checkoutItems,
            allocations,
            queueState,
            contributions: [],
          },
        ],
        { session: transaction },
      );

      lockedCart.status = 'in-checkout';
      lockedCart.activeCheckoutId = created._id;
      await lockedCart.save({ session: transaction });

      const createdOrder =
        created.status === 'paid' ? await dispatchOrderForCheckout(created, lockedCart, table, transaction) : null;

      return { checkout: created, order: createdOrder, lockedCart };
    }),
  );

  if (checkout.status === 'paying' && checkout.splitMode === 'free-queue' && checkout.queueState?.turnExpiresAt) {
    scheduleQueueTurnTimeout(checkout.id, checkout.queueState.turnExpiresAt);
  }

  notifyCartUpdated(lockedCart.participants);
  notifyCheckoutUpdated(lockedCart.participants);
  notifyTableChanged(table.id);

  return formatCheckout(checkout, lockedCart, order);
}

export async function cancelCheckout(qrToken: string, customerId: string): Promise<void> {
  const { table, cart, isHost } = await requireParticipantContext(qrToken, customerId);
  if (!isHost) throw new HttpError(403, 'HOST_ONLY');
  if (!cart.activeCheckoutId) throw new HttpError(409, 'NO_ACTIVE_CHECKOUT');

  const checkoutId = String(cart.activeCheckoutId);

  await mongoose.connection.transaction(async (transaction) => {
    const checkout = await Checkout.findById(cart.activeCheckoutId).session(transaction).exec();
    if (!checkout || checkout.status === 'paid' || checkout.status === 'cancelled') {
      throw new HttpError(409, 'NO_ACTIVE_CHECKOUT');
    }
    if (checkout.paidAmountLkr > 0) {
      throw new HttpError(409, 'CHECKOUT_ALREADY_HAS_PAYMENTS');
    }

    checkout.status = 'cancelled';
    await checkout.save({ session: transaction });

    await Cart.updateOne(
      { _id: cart._id },
      { $set: { status: 'open', activeCheckoutId: null } },
      { session: transaction },
    ).exec();
  });

  clearQueueTimer(checkoutId);
  notifyCartUpdated(cart.participants);
  notifyCheckoutUpdated(cart.participants);
  notifyTableChanged(table.id);
}

export async function confirmAllocatedPayment(qrToken: string, customerId: string): Promise<CheckoutSummary> {
  const { table, cart } = await requireParticipantContext(qrToken, customerId);
  if (!cart.activeCheckoutId) throw new HttpError(409, 'NO_ACTIVE_CHECKOUT');

  const { checkout, order, changed } = await mongoose.connection.transaction(async (transaction) => {
    const current = await Checkout.findById(cart.activeCheckoutId).session(transaction).exec();
    if (!current || current.status === 'cancelled') throw new HttpError(409, 'NO_ACTIVE_CHECKOUT');
    if (current.splitMode === 'free-queue') throw new HttpError(409, 'USE_QUEUE_TURN_PAYMENT');

    const allocation = current.allocations.find((entry) => String(entry.customerId) === customerId);
    if (!allocation) throw new HttpError(403, 'NO_ALLOCATION_FOR_MEMBER');

    if (allocation.isPaid || current.status === 'paid') {
      const existingOrder =
        current.status === 'paid' ? await Order.findOne({ checkoutId: current._id }).session(transaction).exec() : null;
      return { checkout: current, order: existingOrder, changed: false };
    }
    if (current.status !== 'paying') throw new HttpError(409, 'NO_ACTIVE_CHECKOUT');

    const now = new Date();
    const amount = allocation.assignedAmountLkr;
    allocation.isPaid = true;
    current.contributions.push({
      customerId: new mongoose.Types.ObjectId(customerId),
      amountLkr: amount,
      type: 'member-share',
      paidAt: now,
    });
    current.paidAmountLkr += amount;
    current.remainingAmountLkr = Math.max(0, current.totalAmountLkr - current.paidAmountLkr);

    let createdOrder = null;
    if (current.remainingAmountLkr === 0) {
      current.status = 'paid';
      createdOrder = await dispatchOrderForCheckout(current, cart, table, transaction);
    }

    await current.save({ session: transaction });
    return { checkout: current, order: createdOrder, changed: true };
  });

  if (changed) {
    notifyCheckoutUpdated(cart.participants);
    notifyTableChanged(table.id);
  }
  return formatCheckout(checkout, cart, order);
}

export async function submitFreeQueueTurn(
  qrToken: string,
  customerId: string,
  amountLkr: number,
): Promise<CheckoutSummary> {
  const { table, cart } = await requireParticipantContext(qrToken, customerId);
  if (!cart.activeCheckoutId) throw new HttpError(409, 'NO_ACTIVE_CHECKOUT');

  await advanceExpiredQueueTurn(String(cart.activeCheckoutId));
  const turnSeconds = await getFreeSplitTurnSeconds();

  const { checkout, order } = await mongoose.connection.transaction(async (transaction) => {
    const current = await Checkout.findById(cart.activeCheckoutId).session(transaction).exec();
    if (!current || current.status !== 'paying') throw new HttpError(409, 'NO_ACTIVE_CHECKOUT');
    if (current.splitMode !== 'free-queue' || !current.queueState) throw new HttpError(409, 'NOT_FREE_QUEUE');

    const queue = current.queueState;
    if (queue.isQueueFinished || String(queue.activeCustomerId) !== customerId) {
      throw new HttpError(409, 'NOT_YOUR_TURN');
    }
    if (amountLkr > current.remainingAmountLkr) {
      throw new HttpError(400, 'AMOUNT_EXCEEDS_REMAINING');
    }

    const now = new Date();
    current.contributions.push({
      customerId: new mongoose.Types.ObjectId(customerId),
      amountLkr,
      type: 'member-share',
      paidAt: now,
    });
    current.paidAmountLkr += amountLkr;
    current.remainingAmountLkr = Math.max(0, current.totalAmountLkr - current.paidAmountLkr);

    let createdOrder = null;
    if (current.remainingAmountLkr === 0) {
      current.status = 'paid';
      queue.isQueueFinished = true;
      queue.activeCustomerId = null;
      queue.turnExpiresAt = null;
      createdOrder = await dispatchOrderForCheckout(current, cart, table, transaction);
    } else {
      queue.currentTurnIndex += 1;
      if (queue.currentTurnIndex >= queue.turnOrderCustomerIds.length) {
        queue.isQueueFinished = true;
        queue.activeCustomerId = null;
        queue.turnExpiresAt = null;
      } else {
        queue.activeCustomerId = queue.turnOrderCustomerIds[queue.currentTurnIndex];
        queue.turnExpiresAt = null;
      }
    }

    await current.save({ session: transaction });
    return { checkout: current, order: createdOrder };
  });

  if (
    checkout.status === 'paying' &&
    checkout.queueState &&
    !checkout.queueState.isQueueFinished &&
    checkout.queueState.turnExpiresAt
  ) {
    scheduleQueueTurnTimeout(checkout.id, checkout.queueState.turnExpiresAt);
  } else {
    clearQueueTimer(checkout.id);
  }

  notifyCheckoutUpdated(cart.participants);
  notifyTableChanged(table.id);
  return formatCheckout(checkout, cart, order);
}

export async function payHostRemainder(qrToken: string, customerId: string): Promise<CheckoutSummary> {
  const { table, cart, isHost } = await requireParticipantContext(qrToken, customerId);
  if (!isHost) throw new HttpError(403, 'HOST_ONLY');
  if (!cart.activeCheckoutId) throw new HttpError(409, 'NO_ACTIVE_CHECKOUT');

  await advanceExpiredQueueTurn(String(cart.activeCheckoutId));

  const { checkout, order, changed } = await mongoose.connection.transaction(async (transaction) => {
    const current = await Checkout.findById(cart.activeCheckoutId).session(transaction).exec();
    if (!current || current.status === 'cancelled') throw new HttpError(409, 'NO_ACTIVE_CHECKOUT');
    if (current.splitMode !== 'free-queue' || !current.queueState) throw new HttpError(409, 'NOT_FREE_QUEUE');

    if (current.status === 'paid' || current.remainingAmountLkr === 0) {
      const existingOrder = await Order.findOne({ checkoutId: current._id }).session(transaction).exec();
      return { checkout: current, order: existingOrder, changed: false };
    }
    if (current.status !== 'paying') throw new HttpError(409, 'NO_ACTIVE_CHECKOUT');
    if (!current.queueState.isQueueFinished) throw new HttpError(409, 'QUEUE_STILL_RUNNING');

    const remainder = current.remainingAmountLkr;
    current.contributions.push({
      customerId: new mongoose.Types.ObjectId(customerId),
      amountLkr: remainder,
      type: 'host-remainder',
      paidAt: new Date(),
    });
    current.paidAmountLkr += remainder;
    current.remainingAmountLkr = 0;
    current.status = 'paid';

    const createdOrder = await dispatchOrderForCheckout(current, cart, table, transaction);
    await current.save({ session: transaction });
    return { checkout: current, order: createdOrder, changed: true };
  });

  if (changed) {
    clearQueueTimer(checkout.id);
    notifyCheckoutUpdated(cart.participants);
    notifyTableChanged(table.id);
  }
  return formatCheckout(checkout, cart, order);
}

export async function restartFreeQueue(
  qrToken: string,
  customerId: string,
  input: RestartQueueInput,
): Promise<CheckoutSummary> {
  const { table, cart, isHost } = await requireParticipantContext(qrToken, customerId);
  if (!isHost) throw new HttpError(403, 'HOST_ONLY');
  if (!cart.activeCheckoutId) throw new HttpError(409, 'NO_ACTIVE_CHECKOUT');

  await advanceExpiredQueueTurn(String(cart.activeCheckoutId));
  const turnSeconds = await getFreeSplitTurnSeconds();

  const participantSet = new Set(
    cart.participants
      .map((p) => (p.customerId ? String(p.customerId) : null))
      .filter((id): id is string => Boolean(id)),
  );

  const { checkout, order } = await mongoose.connection.transaction(async (transaction) => {
    const current = await Checkout.findById(cart.activeCheckoutId).session(transaction).exec();
    if (!current || current.status !== 'paying') throw new HttpError(409, 'NO_ACTIVE_CHECKOUT');
    if (current.splitMode !== 'free-queue' || !current.queueState) throw new HttpError(409, 'NOT_FREE_QUEUE');
    if (!current.queueState.isQueueFinished) throw new HttpError(409, 'QUEUE_STILL_RUNNING');
    if (input.hostAmountLkr > current.remainingAmountLkr) throw new HttpError(400, 'AMOUNT_EXCEEDS_REMAINING');

    const now = new Date();
    if (input.hostAmountLkr > 0) {
      current.contributions.push({
        customerId: new mongoose.Types.ObjectId(customerId),
        amountLkr: input.hostAmountLkr,
        type: 'member-share',
        paidAt: now,
      });
      current.paidAmountLkr += input.hostAmountLkr;
      current.remainingAmountLkr = Math.max(0, current.totalAmountLkr - current.paidAmountLkr);
    }

    let createdOrder = null;
    if (current.remainingAmountLkr === 0) {
      current.status = 'paid';
      createdOrder = await dispatchOrderForCheckout(current, cart, table, transaction);
    } else {
      let nextOrderIds: string[];
      if (input.participantCustomerIds && input.participantCustomerIds.length > 0) {
        nextOrderIds = [...new Set(input.participantCustomerIds)];
        if (nextOrderIds.some((id) => !participantSet.has(id))) {
          throw new HttpError(400, 'INVALID_SPLIT_ALLOCATIONS');
        }
      } else {
        nextOrderIds = current.queueState.turnOrderCustomerIds.map((id) => String(id));
      }

      const ordered = nextOrderIds.map((id) => new mongoose.Types.ObjectId(id));
      current.queueState.turnOrderCustomerIds = ordered;
      current.queueState.currentTurnIndex = 0;
      current.queueState.activeCustomerId = ordered[0] ?? null;
      current.queueState.turnExpiresAt = null;
      current.queueState.isQueueFinished = ordered.length === 0;
    }

    await current.save({ session: transaction });
    return { checkout: current, order: createdOrder };
  });

  if (
    checkout.status === 'paying' &&
    checkout.queueState &&
    !checkout.queueState.isQueueFinished &&
    checkout.queueState.turnExpiresAt
  ) {
    scheduleQueueTurnTimeout(checkout.id, checkout.queueState.turnExpiresAt);
  } else {
    clearQueueTimer(checkout.id);
  }

  notifyCheckoutUpdated(cart.participants);
  notifyTableChanged(table.id);
  return formatCheckout(checkout, cart, order);
}

export async function orderAgain(qrToken: string, customerId: string): Promise<{ currentRound: number }> {
  const { table, cart, isHost } = await requireParticipantContext(qrToken, customerId);
  if (!isHost) throw new HttpError(403, 'HOST_ONLY');
  if (!cart.activeCheckoutId) throw new HttpError(409, 'NO_ACTIVE_CHECKOUT');

  const nextRound = await mongoose.connection.transaction(async (transaction) => {
    const checkout = await Checkout.findById(cart.activeCheckoutId).session(transaction).exec();
    if (!checkout || checkout.status !== 'paid') throw new HttpError(409, 'CHECKOUT_NOT_PAID');

    const updatedCart = await Cart.findOneAndUpdate(
      { _id: cart._id, activeCheckoutId: checkout._id },
      {
        $set: { status: 'open', items: [], activeCheckoutId: null },
        $inc: { currentRound: 1 },
      },
      { session: transaction, returnDocument: 'after' },
    ).exec();

    if (!updatedCart) throw new HttpError(409, 'NO_ACTIVE_CHECKOUT');
    return updatedCart.currentRound;
  });

  notifyCartUpdated(cart.participants);
  notifyCheckoutUpdated(cart.participants);
  notifyTableChanged(table.id);

  void DiningTable.exists({ _id: table._id }).exec();
  return { currentRound: nextRound };
}
