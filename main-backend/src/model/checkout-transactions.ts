import { randomBytes } from 'node:crypto';
import mongoose, { type ClientSession, type Types } from 'mongoose';
import { RestaurantSettings } from './accounts.js';
import { TableVisit } from './dining.js';
import { orderStatuses, type Id, type OrderStatus } from './fields.js';
import { MenuItem } from './menu.js';
import { Cart, Checkout, Order, PickupWindow, type CartData, type CheckoutData, type PricedLine } from './ordering.js';
import { localTime, requireRule } from './persistence.js';
import { lockTable } from './table-schedule.js';

const contains = (ids: Types.ObjectId[], candidate: Id) => ids.some((id) => id.equals(candidate));

type Allocation = { userId: Id; amountMinor: number };
type AllocateShares = (input: {
  lines: PricedLine[]; cartLines: CartData['lines']; participantIds: Types.ObjectId[]; totalMinor: number;
}) => Allocation[];

async function diningTableFor(cart: CartData, session: ClientSession) {
  if (cart.type !== 'dine-in') return null;
  requireRule(cart.visitId, 'VISIT_NOT_ACTIVE');
  const visit = await TableVisit.findById(cart.visitId).select('tableId').session(session);
  requireRule(visit, 'VISIT_NOT_ACTIVE');
  const table = await lockTable(visit.tableId, session);
  requireRule(table.activeVisitId?.equals(cart.visitId)
    && await TableVisit.exists({ _id: visit.id, status: 'seated' }).session(session), 'VISIT_NOT_ACTIVE');
  return table;
}

async function menuFor(lines: readonly { menuItemId: Id }[], when: Date, session: ClientSession, serialize: boolean) {
  const settings = await RestaurantSettings.findById('restaurant').session(session);
  requireRule(settings, 'MISSING_RESTAURANT_SETTINGS');
  const local = localTime(when, settings.timezone);
  const ids = [...new Set(lines.map(({ menuItemId }) => String(menuItemId)))].sort();
  const items = new Map<string, InstanceType<typeof MenuItem>>();
  for (const id of ids) {
    const filter = { _id: id, soldOut: false, archivedAt: { $exists: false } };
    const item = serialize
      ? await MenuItem.findOneAndUpdate(filter, { $inc: { confirmationRevision: 1 } }, { returnDocument: 'after', session, timestamps: false })
      : await MenuItem.findOne(filter).session(session);
    requireRule(item && (!item.serviceWindows.length || item.serviceWindows.some((window) => (
      window.weekday === local.weekday && window.startMinute <= local.minute && local.minute < window.endMinute
    ))), 'MENU_CHANGED');
    items.set(id, item);
  }
  return { items, currency: settings.currency };
}

function pickupFilter(id: Id, now: Date) {
  return { _id: id, enabled: true, endsAt: { $gt: now }, $expr: { $lt: ['$confirmedCount', '$capacity'] } };
}

export function lockCheckout({ cartId, hostId, cartVersion, splitMode, allocateShares }: {
  cartId: Id; hostId: Id; cartVersion: number; splitMode: CheckoutData['splitMode']; allocateShares: AllocateShares;
}) {
  return mongoose.connection.transaction(async (session) => {
    const cart = await Cart.findOne({ _id: cartId, hostId, status: 'open', __v: cartVersion }).session(session);
    requireRule(cart && cart.lines.length > 0, 'CART_NOT_LOCKABLE');
    await diningTableFor(cart, session);
    const now = new Date();
    const pickup = cart.type === 'takeaway' && cart.pickupWindowId
      ? await PickupWindow.findOne(pickupFilter(cart.pickupWindowId, now)).session(session) : null;
    requireRule(cart.type !== 'takeaway' || pickup, 'PICKUP_UNAVAILABLE');
    const menu = await menuFor(cart.lines, pickup && pickup.startsAt > now ? pickup.startsAt : now, session, false);
    const lines: PricedLine[] = cart.lines.map((line) => {
      const item = menu.items.get(String(line.menuItemId));
      requireRule(item, 'MENU_CHANGED');
      return {
        cartLineId: line._id, menuItemId: line.menuItemId, addedBy: line.addedBy, quantity: line.quantity,
        name: item.name, unitPriceMinor: item.priceMinor,
      };
    });
    const totalMinor = lines.reduce((sum, line) => sum + line.quantity * line.unitPriceMinor, 0);
    const participantIds = cart.participants.map(({ userId }) => userId);
    const shares = allocateShares({ lines, cartLines: cart.lines, participantIds, totalMinor });
    requireRule(Array.isArray(shares) && shares.length === participantIds.length
      && shares.every(({ userId }) => contains(participantIds, userId)), 'INVALID_SHARES');
    const last = await Checkout.findOne({ cartId, round: cart.round }).sort({ revision: -1 }).session(session);
    const checkout = new Checkout({
      cartId, round: cart.round, revision: (last?.revision ?? 0) + 1,
      pickupWindowId: cart.pickupWindowId, currency: menu.currency, lines, splitMode, shares, totalMinor,
    });
    cart.set({ status: 'locked', currentCheckoutId: checkout.id });
    await cart.save({ session });
    return checkout.save({ session });
  });
}

export function recordSimulatedPayment({ checkoutId, payerId, idempotencyKey, mode, expectedAmountMinor }: {
  checkoutId: Id; payerId: Id; idempotencyKey: string; mode: 'share' | 'cover-balance'; expectedAmountMinor: number;
}) {
  return mongoose.connection.transaction(async (session) => {
    requireRule(typeof idempotencyKey === 'string' && idempotencyKey.length >= 1
      && idempotencyKey.length <= 128 && idempotencyKey.trim() === idempotencyKey, 'INVALID_IDEMPOTENCY_KEY');
    const checkout = await Checkout.findById(checkoutId).select('+contributions.idempotencyKey').session(session);
    const share = checkout?.shares.find(({ userId }) => userId.equals(payerId));
    requireRule(checkout && share, 'CHECKOUT_NOT_FOUND');
    requireRule(checkout.status !== 'invalidated', 'CHECKOUT_INVALIDATED');
    const previous = checkout.contributions.find((entry) => entry.idempotencyKey === idempotencyKey);
    if (previous) {
      requireRule(previous.paidBy.equals(payerId) && previous.mode === mode && previous.amountMinor === expectedAmountMinor,
        'IDEMPOTENCY_KEY_CONFLICT');
      const order = checkout.status === 'confirmed' ? await Order.findOne({ checkoutId }).session(session) : null;
      return { status: checkout.status, order, amountMinor: previous.amountMinor, replayed: true };
    }
    requireRule(checkout.status === 'open', 'CHECKOUT_NOT_OPEN');
    const cart = await Cart.findOne({ _id: checkout.cartId, currentCheckoutId: checkout.id, status: 'locked' }).session(session);
    requireRule(cart, 'CHECKOUT_NOT_OPEN');
    const table = await diningTableFor(cart, session);
    const now = new Date();
    const remaining = checkout.totalMinor - checkout.contributions.reduce((sum, entry) => sum + entry.amountMinor, 0);
    requireRule(mode === 'share' || mode === 'cover-balance', 'INVALID_PAYMENT_MODE');
    requireRule(mode !== 'share' || !checkout.contributions.some(({ paidBy }) => paidBy.equals(payerId)), 'SHARE_ALREADY_PAID');
    const amountMinor = mode === 'share' ? share.amountMinor : remaining;
    requireRule(amountMinor > 0 && amountMinor <= remaining && amountMinor === expectedAmountMinor, 'PAYMENT_AMOUNT_CHANGED');

    const fullyPaid = amountMinor === remaining;
    let pickup;
    if (cart.type === 'takeaway') {
      requireRule(checkout.pickupWindowId, 'PICKUP_UNAVAILABLE');
      const filter = pickupFilter(checkout.pickupWindowId, now);
      pickup = fullyPaid
        ? await PickupWindow.findOneAndUpdate(filter, { $inc: { confirmedCount: 1, __v: 1 } }, { returnDocument: 'after', session })
        : await PickupWindow.findOne(filter).session(session);
      requireRule(pickup, 'PICKUP_UNAVAILABLE');
    }
    await menuFor(checkout.lines, pickup && pickup.startsAt > now ? pickup.startsAt : now, session, true);
    checkout.contributions.push({ paidBy: payerId, idempotencyKey, amountMinor, mode, paidAt: now });
    checkout.status = fullyPaid ? 'confirmed' : 'open';
    await checkout.save({ session });
    if (!fullyPaid) return { status: 'open', order: null, amountMinor, replayed: false };

    const order = await new Order({
      checkoutId, cartId: cart.id, round: checkout.round, participantIds: checkout.shares.map(({ userId }) => userId),
      type: cart.type, currency: checkout.currency, totalMinor: checkout.totalMinor, lines: checkout.lines,
      visitId: cart.visitId, tableLabel: table?.label,
      pickupWindowId: pickup?.id, pickupStartsAt: pickup?.startsAt, pickupEndsAt: pickup?.endsAt,
      collectionCode: pickup && randomBytes(6).toString('hex').toUpperCase(),
      statusHistory: [{ status: 'received', at: now }],
    }).save({ session });
    cart.currentCheckoutId = undefined;
    if (cart.type === 'dine-in') {
      cart.set({ round: cart.round + 1, status: 'open', lines: [] });
      for (const participant of cart.participants) participant.readyAt = undefined;
    } else {
      cart.set({ status: 'complete', inviteExpiresAt: now });
    }
    await cart.save({ session });
    return { status: 'confirmed', order, amountMinor, replayed: false };
  });
}

export function invalidateCheckout({ checkoutId, reason }: { checkoutId: Id; reason: NonNullable<CheckoutData['invalidationReason']> }) {
  return mongoose.connection.transaction(async (session) => {
    const checkout = await Checkout.findOne({ _id: checkoutId, status: 'open' }).session(session);
    requireRule(checkout, 'CHECKOUT_NOT_OPEN');
    const cart = await Cart.findOne({ _id: checkout.cartId, currentCheckoutId: checkout.id, status: 'locked' }).session(session);
    requireRule(cart, 'CHECKOUT_NOT_OPEN');
    checkout.set({ status: 'invalidated', invalidatedAt: new Date(), invalidationReason: reason });
    cart.set({ status: 'open', currentCheckoutId: undefined });
    await checkout.save({ session });
    await cart.save({ session });
    return checkout;
  });
}

export async function advanceOrder({ orderId, staffId, status }: { orderId: Id; staffId: Id; status: OrderStatus }) {
  const previous = orderStatuses[orderStatuses.indexOf(status) - 1];
  requireRule(previous && staffId, 'INVALID_ORDER_TRANSITION');
  const order = await Order.findOneAndUpdate({ _id: orderId, status: previous }, {
    $set: { status }, $push: { statusHistory: { status, at: new Date(), by: staffId } }, $inc: { __v: 1 },
  }, { returnDocument: 'after', runValidators: true });
  requireRule(order, 'INVALID_ORDER_TRANSITION');
  return order;
}
