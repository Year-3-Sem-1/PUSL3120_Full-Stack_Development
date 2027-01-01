import { randomInt } from 'node:crypto';
import mongoose, { type ClientSession } from 'mongoose';
import { Customer } from '../model/accounts.js';
import { Cart, type CartData } from '../model/cart.js';
import { Checkout } from '../model/checkout.js';
import { DiningTable, TableVisit, type VisitType } from '../model/dining.js';
import { notifySessionChanged, notifyTableChanged } from '../sockets/index.js';
import { HttpError } from '../utils/http-error.js';
import { bookingsClash, fitsBookingHours } from './booking-rules.js';
import { clearQueueTimer } from './checkout.js';
import { findTableByQrToken } from './qr.js';
import { getRestaurantSettings } from './settings.js';
import { currentStartCode, tableState } from './table-display.js';
import { startCleaning } from './table-qr.js';

const checkInEarlyMinutes = 15;
const startCodeMinutes = 2;
const extendFromMinutes = 15;
const extendMinutes = 20;

const addMinutes = (date: Date, minutes: number) => new Date(date.getTime() + minutes * 60_000);

type Visit = {
  id: string;
  visitType: VisitType;
  partySize: number;
  joinPin: string;
  endsAt: Date;
  hostCustomerId?: mongoose.Types.ObjectId | null;
};
type Participants = CartData['participants'];

/** Only bookings have an end time to move, and only shortly before it. */
const canExtend = ({ visitType, endsAt }: Pick<Visit, 'visitType' | 'endsAt'>, now: Date) =>
  visitType === 'reservation' && endsAt <= addMinutes(now, extendFromMinutes);

function sessionSummary(visit: Visit, participants: Participants, customerId: string, now: Date) {
  const isHost = String(visit.hostCustomerId) === customerId;
  return {
    id: visit.id,
    partySize: visit.partySize,
    endsAt: visit.endsAt,
    isHost,
    canExtend: isHost && canExtend(visit, now),
    // Only the host decides who joins.
    joinPin: isHost && visit.partySize > 1 ? visit.joinPin : null,
    participants: participants.map(({ displayName, isHost }) => ({ name: displayName, isHost })),
  };
}

type SessionCustomer = { id: string; name: string };

/** Every session starts with an empty cart that only the host is part of. */
async function openCart(
  visitId: mongoose.Types.ObjectId,
  tableId: mongoose.Types.ObjectId,
  host: SessionCustomer,
  now: Date,
  transaction: ClientSession,
) {
  const [cart] = await Cart.create(
    [
      {
        visitId,
        tableId,
        hostCustomerId: host.id,
        participants: [{ customerId: host.id, displayName: host.name, isHost: true, joinedAt: now }],
      },
    ],
    { session: transaction },
  );
  return cart?.participants ?? [];
}

const findSeatedVisit = (table: { activeVisitId?: mongoose.Types.ObjectId | null }) =>
  TableVisit.findOne({ _id: table.activeVisitId ?? null, status: 'seated' }).exec();

/** The session at the scanned table, or null if this customer is not part of it. */
export async function getMySession(qrToken: string, customerId: string, now = new Date()) {
  const table = await findTableByQrToken(qrToken);
  const visit = await findSeatedVisit(table);
  if (!visit) return null;
  const cart = await Cart.findOne({ visitId: visit._id, 'participants.customerId': customerId }).exec();
  return cart ? sessionSummary(visit, cart.participants, customerId, now) : null;
}

/** Any ongoing seated table session this customer is currently participating in (walk-in or reservation). */
export async function getMyActiveSession(customerId: string) {
  const carts = await Cart.find({ 'participants.customerId': customerId, status: { $ne: 'closed' } })
    .sort({ updatedAt: -1 })
    .exec();

  for (const cart of carts) {
    const visit = await TableVisit.findOne({ _id: cart.visitId, status: 'seated' }).exec();
    if (!visit) continue;
    const table = await DiningTable.findOne({ _id: cart.tableId, activeVisitId: visit._id }).exec();
    if (!table?.qrToken) continue;

    return {
      id: visit.id,
      qrToken: table.qrToken,
      tableLabel: table.label,
      hall: table.hall,
      visitType: visit.visitType,
      partySize: visit.partySize,
      endsAt: visit.endsAt,
      isHost: String(visit.hostCustomerId) === customerId,
      currentRound: cart.currentRound,
      cartStatus: cart.status,
      itemCount: cart.items.reduce((sum, item) => sum + item.quantity, 0),
    };
  }

  return null;
}

/**
 * When a booking is given up. Checking in needs the QR code that comes after
 * cleaning, so if the guests before stayed late, the time counts from then.
 */
function checkInCloses(
  startsAt: Date,
  table: { cleaningUntil?: Date | null; qrTokenIssuedAt?: Date | null },
  noShowCancelMinutes: number,
) {
  const readyAt = [startsAt, table.cleaningUntil, table.qrTokenIssuedAt].map((date) => date?.getTime() ?? 0);
  return addMinutes(new Date(Math.max(...readyAt)), noShowCancelMinutes);
}

/** Explains why check-in isn't possible. It only ever mentions the customer's own bookings. */
async function checkInProblem(tableId: mongoose.Types.ObjectId, customerId: string, now: Date) {
  const mine = await TableVisit.find({
    tableId,
    hostCustomerId: customerId,
    status: { $in: ['reserved', 'no-show'] },
    endsAt: { $gt: now },
  })
    .sort({ startsAt: 1 })
    .exec();
  if (mine.some((visit) => visit.startsAt <= now)) return new HttpError(409, 'BOOKING_MISSED');
  if (mine.length > 0) return new HttpError(409, 'CHECK_IN_TOO_EARLY');
  return new HttpError(404, 'NO_BOOKING_HERE');
}

/** Starts the session of a booking. Only the customer who booked can do this, at the table they booked. */
export async function checkIn(input: { qrToken: string; customer: SessionCustomer }, now = new Date()) {
  const { qrToken, customer } = input;
  const table = await findTableByQrToken(qrToken);
  if (!table.isActive) throw new HttpError(409, 'TABLE_NOT_ACTIVE');

  // The first try may have worked even though its answer never arrived.
  const current = await getMySession(qrToken, customer.id, now);
  if (current) return current;

  const { noShowCancelMinutes } = await getRestaurantSettings();
  const bookings = await TableVisit.find({
    tableId: table._id,
    hostCustomerId: customer.id,
    status: 'reserved',
    startsAt: { $lte: addMinutes(now, checkInEarlyMinutes) },
    endsAt: { $gt: now },
  })
    .sort({ startsAt: 1 })
    .exec();
  const booking = bookings.find(({ startsAt }) => checkInCloses(startsAt, table, noShowCancelMinutes) > now);
  if (!booking) throw await checkInProblem(table._id, customer.id, now);

  const participants = await mongoose.connection.transaction(async (transaction) => {
    // Only works while the table is empty, so two sessions can never start on it.
    const taken = await DiningTable.findOneAndUpdate(
      { _id: table._id, qrToken, isActive: true, activeVisitId: null },
      { $set: { activeVisitId: booking._id } },
      { session: transaction },
    ).exec();
    if (!taken) throw new HttpError(409, 'TABLE_OCCUPIED');

    const seated = await TableVisit.findOneAndUpdate(
      { _id: booking._id, tableId: table._id, status: 'reserved' },
      { $set: { status: 'seated', checkedInAt: now } },
      { session: transaction },
    ).exec();
    if (!seated) throw new HttpError(409, 'BOOKING_NOT_CHANGEABLE');

    return openCart(booking._id, table._id, customer, now, transaction);
  });

  notifyTableChanged(table.id);
  return sessionSummary(booking, participants, customer.id, now);
}

/** The scanned dine-in table, if a session can start on it now. */
async function freeDineInTable(qrToken: string, now: Date) {
  const table = await findTableByQrToken(qrToken);
  if (table.tableType !== 'walk-in') throw new HttpError(409, 'TABLE_FOR_RESERVATIONS');
  const state = tableState(table, now);
  if (state === 'occupied') throw new HttpError(409, 'SESSION_ALREADY_STARTED');
  if (state !== 'available') throw new HttpError(409, 'TABLE_NOT_ACTIVE');
  return table;
}

/**
 * Shows a short code on the table's tablet. Someone with only a photo of the
 * QR can't see it. If a code is already showing it stays, so two people
 * pressing Start don't cancel each other's code.
 */
export async function showStartCode(qrToken: string, now = new Date()) {
  const table = await freeDineInTable(qrToken, now);
  const expiresAt = addMinutes(now, startCodeMinutes);

  const shown = await DiningTable.findOneAndUpdate(
    {
      _id: table._id,
      activeVisitId: null,
      $or: [{ startCodeExpiresAt: null }, { startCodeExpiresAt: { $lte: now } }],
    },
    { $set: { startCode: String(randomInt(1000, 10_000)), startCodeExpiresAt: expiresAt } },
  ).exec();
  if (shown) {
    notifyTableChanged(table.id);
    return { expiresInSeconds: startCodeMinutes * 60 };
  }

  const current = currentStartCode((await DiningTable.findById(table._id).exec()) ?? table, now);
  if (!current) throw new HttpError(409, 'SESSION_ALREADY_STARTED');
  return { expiresInSeconds: Math.ceil((current.expiresAt.getTime() - now.getTime()) / 1000) };
}

/** Starts a dine-in session, if the code matches the one on the tablet. */
export async function startDineIn(
  input: { qrToken: string; customer: SessionCustomer; code: string; partySize: number },
  now = new Date(),
) {
  const { qrToken, customer, code, partySize } = input;

  // The first try may have worked even though its answer never arrived.
  const current = await getMySession(qrToken, customer.id, now);
  if (current) return current;

  const table = await freeDineInTable(qrToken, now);
  if (partySize > table.capacity) throw new HttpError(400, 'PARTY_TOO_LARGE');
  const shown = currentStartCode(table, now);
  if (!shown) throw new HttpError(410, 'START_CODE_EXPIRED');
  if (shown.code !== code) throw new HttpError(400, 'WRONG_START_CODE');

  const { defaultVisitMinutes } = await getRestaurantSettings();
  const visit = new TableVisit({
    tableId: table._id,
    hostCustomerId: customer.id,
    hostName: customer.name,
    visitType: 'walk-in',
    partySize,
    joinPin: String(randomInt(1000, 10_000)),
    status: 'seated',
    startsAt: now,
    endsAt: addMinutes(now, defaultVisitMinutes),
    checkedInAt: now,
  });

  const participants = await mongoose.connection.transaction(async (transaction) => {
    // Only works while the table is empty, so two sessions can never start on it.
    const taken = await DiningTable.findOneAndUpdate(
      { _id: table._id, qrToken, isActive: true, activeVisitId: null, startCode: code },
      { $set: { activeVisitId: visit._id, startCode: null, startCodeExpiresAt: null } },
      { session: transaction },
    ).exec();
    if (!taken) throw new HttpError(409, 'SESSION_ALREADY_STARTED');

    await TableVisit.create([visit.toObject()], { session: transaction });
    return openCart(visit._id, table._id, customer, now, transaction);
  });

  notifyTableChanged(table.id);
  return sessionSummary(visit, participants, customer.id, now);
}

/** Adds a friend to the session at the scanned table, if they know the host's PIN. */
export async function joinSession(
  input: { qrToken: string; customer: SessionCustomer; pin: string },
  now = new Date(),
) {
  const { qrToken, customer, pin } = input;
  const current = await getMySession(qrToken, customer.id, now);
  if (current) return current;

  const table = await findTableByQrToken(qrToken);
  const visit = await findSeatedVisit(table);
  if (!visit) throw new HttpError(409, 'NO_SESSION_HERE');
  if (visit.partySize === 1) throw new HttpError(409, 'SESSION_NOT_SHARED');
  if (visit.joinPin !== pin) throw new HttpError(400, 'WRONG_PIN');

  // Checks for a free place and takes it in one step, so two friends can't both get the last one.
  const cart = await Cart.findOneAndUpdate(
    {
      visitId: visit._id,
      status: { $ne: 'closed' },
      'participants.customerId': { $ne: customer.id },
      $expr: { $lt: [{ $size: '$participants' }, visit.partySize] },
    },
    { $push: { participants: { customerId: customer.id, displayName: customer.name, joinedAt: now } } },
    { returnDocument: 'after' },
  ).exec();
  if (!cart) {
    // Joined already, when the button was pressed twice.
    const joined = await getMySession(qrToken, customer.id, now);
    if (joined) return joined;
    throw new HttpError(409, 'SESSION_FULL');
  }

  notifySessionChanged(cart.participants);
  return sessionSummary(visit, cart.participants, customer.id, now);
}

/** The session at the scanned table, if this customer is its host. */
async function findHostedSession(qrToken: string, customerId: string) {
  const table = await findTableByQrToken(qrToken);
  const visit = await findSeatedVisit(table);
  if (!visit) throw new HttpError(409, 'NO_SESSION_HERE');
  if (String(visit.hostCustomerId) !== customerId) throw new HttpError(403, 'HOST_ONLY');
  return { table, visit };
}

/** Ends the session for everyone at the table and starts cleaning. Refused while a checkout is in progress. */
export async function endSession(input: { qrToken: string; customerId: string }, now = new Date()) {
  const { table, visit } = await findHostedSession(input.qrToken, input.customerId);

  const unpaidCheckout = await Checkout.exists({
    visitId: visit._id,
    status: { $in: ['splitting', 'paying'] },
  }).exec();
  if (unpaidCheckout) throw new HttpError(409, 'CHECKOUT_IN_PROGRESS');

  const cart = await mongoose.connection.transaction(async (transaction) => {
    const freed = await DiningTable.findOneAndUpdate(
      { _id: table._id, activeVisitId: visit._id },
      { $set: startCleaning(now) },
      { session: transaction },
    ).exec();
    if (!freed) throw new HttpError(409, 'NO_SESSION_HERE');

    await TableVisit.updateOne(
      { _id: visit._id },
      { $set: { status: 'closed', closedAt: now } },
      { session: transaction },
    ).exec();
    return Cart.findOneAndUpdate(
      { visitId: visit._id },
      { $set: { status: 'closed', activeCheckoutId: null } },
      { session: transaction },
    ).exec();
  });

  if (cart?.activeCheckoutId) clearQueueTimer(String(cart.activeCheckoutId));
  notifyTableChanged(table.id);
  notifySessionChanged(cart?.participants ?? []);
}

/** Gives a booking 20 more minutes, if the next guests and closing time leave room for it. */
export async function extendSession(input: { qrToken: string; customerId: string }, now = new Date()) {
  const { table, visit } = await findHostedSession(input.qrToken, input.customerId);
  if (visit.visitType !== 'reservation') throw new HttpError(409, 'NOTHING_TO_EXTEND');
  const { bookingHours, timezone } = await getRestaurantSettings();

  await mongoose.connection.transaction(async (transaction) => {
    // First on purpose, like in claimTable: extending and booking the same table have to wait for each other.
    await DiningTable.updateOne({ _id: table._id }, { $inc: { holdCount: 1 } }, { session: transaction }).exec();

    const current = await TableVisit.findOne({ _id: visit._id, status: 'seated' }).session(transaction).exec();
    if (!current) throw new HttpError(409, 'NO_SESSION_HERE');
    if (!canExtend(current, now)) throw new HttpError(409, 'EXTEND_TOO_EARLY');

    const from = current.endsAt > now ? current.endsAt : now;
    const longer = { startsAt: current.startsAt, endsAt: addMinutes(from, extendMinutes) };
    if (!fitsBookingHours(longer, bookingHours, timezone)) throw new HttpError(409, 'CLOSING_SOON');

    const nextVisits = await TableVisit.find({
      tableId: table._id,
      $or: [
        { status: 'reserved', endsAt: { $gt: now } },
        { status: 'held', heldUntil: { $gt: now } },
      ],
    })
      .session(transaction)
      .exec();
    if (nextVisits.some((next) => bookingsClash(next, longer))) throw new HttpError(409, 'BOOKED_NEXT');

    current.endsAt = longer.endsAt;
    await current.save({ session: transaction });
  });

  const cart = await Cart.findOne({ visitId: visit._id }).exec();
  notifyTableChanged(table.id);
  notifySessionChanged(cart?.participants ?? []);
  return getMySession(input.qrToken, input.customerId, now);
}

/**
 * Frees the tables of customers who never came. Bookings that are already over
 * are left alone, because they no longer keep a table from anyone.
 */
export async function releaseNoShows(now = new Date()) {
  const { noShowCancelMinutes } = await getRestaurantSettings();
  const missed = {
    status: 'reserved' as const,
    startsAt: { $lte: addMinutes(now, -noShowCancelMinutes) },
    endsAt: { $gt: now },
  };

  for (const { _id, tableId, startsAt } of await TableVisit.find(missed).select('tableId startsAt').exec()) {
    const table = await DiningTable.findById(tableId).exec();
    // Nobody could check in while the guests before were still there.
    if (table?.activeVisitId || (table && checkInCloses(startsAt, table, noShowCancelMinutes) > now)) continue;

    const released = await mongoose.connection.transaction(async (transaction) => {
      const visit = await TableVisit.findOneAndUpdate(
        { ...missed, _id },
        { $set: { status: 'no-show' } },
        { session: transaction },
      ).exec();
      if (visit?.hostCustomerId) {
        await Customer.updateOne(
          { _id: visit.hostCustomerId },
          { $inc: { noShowCount: 1 } },
          { session: transaction },
        ).exec();
      }
      return visit;
    });
    if (released) notifyTableChanged(String(released.tableId));
  }
}
