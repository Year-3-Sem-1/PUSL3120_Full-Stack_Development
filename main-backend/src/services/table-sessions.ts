import { randomInt } from 'node:crypto';
import mongoose, { type ClientSession } from 'mongoose';
import { Customer } from '../model/accounts.js';
import { Cart, type CartData } from '../model/cart.js';
import { DiningTable, TableVisit } from '../model/dining.js';
import { notifySessionChanged, notifyTableChanged } from '../sockets/index.js';
import { HttpError } from '../utils/http-error.js';
import { findTableByQrToken } from './qr.js';
import { getRestaurantSettings } from './settings.js';
import { currentStartCode, tableState } from './table-display.js';

const checkInEarlyMinutes = 15;
const startCodeMinutes = 2;

const addMinutes = (date: Date, minutes: number) => new Date(date.getTime() + minutes * 60_000);

type Visit = {
  id: string;
  partySize: number;
  joinPin: string;
  endsAt: Date;
  hostCustomerId?: mongoose.Types.ObjectId | null;
};
type Participants = CartData['participants'];

function sessionSummary(visit: Visit, participants: Participants, customerId: string) {
  const isHost = String(visit.hostCustomerId) === customerId;
  return {
    id: visit.id,
    partySize: visit.partySize,
    endsAt: visit.endsAt,
    isHost,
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

/** The session at the scanned table, or null if this customer is not part of it. */
export async function getMySession(qrToken: string, customerId: string) {
  const table = await findTableByQrToken(qrToken);
  const visit = await TableVisit.findOne({ _id: table.activeVisitId ?? null, status: 'seated' }).exec();
  if (!visit) return null;
  const cart = await Cart.findOne({ visitId: visit._id, 'participants.customerId': customerId }).exec();
  return cart ? sessionSummary(visit, cart.participants, customerId) : null;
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
  const current = await getMySession(qrToken, customer.id);
  if (current) return current;

  const { noShowCancelMinutes } = await getRestaurantSettings();
  const booking = await TableVisit.findOne({
    tableId: table._id,
    hostCustomerId: customer.id,
    status: 'reserved',
    startsAt: { $lte: addMinutes(now, checkInEarlyMinutes), $gt: addMinutes(now, -noShowCancelMinutes) },
  })
    .sort({ startsAt: 1 })
    .exec();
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
  return sessionSummary(booking, participants, customer.id);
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
  const current = await getMySession(qrToken, customer.id);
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
  return sessionSummary(visit, participants, customer.id);
}

/** Adds a friend to the session at the scanned table, if they know the host's PIN. */
export async function joinSession(
  input: { qrToken: string; customer: SessionCustomer; pin: string },
  now = new Date(),
) {
  const { qrToken, customer, pin } = input;
  const current = await getMySession(qrToken, customer.id);
  if (current) return current;

  const table = await findTableByQrToken(qrToken);
  const visit = await TableVisit.findOne({ _id: table.activeVisitId ?? null, status: 'seated' }).exec();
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
    const joined = await getMySession(qrToken, customer.id);
    if (joined) return joined;
    throw new HttpError(409, 'SESSION_FULL');
  }

  notifySessionChanged(cart.participants.flatMap(({ customerId }) => (customerId ? [String(customerId)] : [])));
  return sessionSummary(visit, cart.participants, customer.id);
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

  for (const { _id } of await TableVisit.find(missed).select('_id').exec()) {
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
