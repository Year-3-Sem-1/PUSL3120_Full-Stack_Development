import mongoose from 'mongoose';
import { Customer } from '../model/accounts.js';
import { Cart } from '../model/cart.js';
import { DiningTable, TableVisit } from '../model/dining.js';
import { notifyTableChanged } from '../sockets/index.js';
import { HttpError } from '../utils/http-error.js';
import { findTableByQrToken } from './qr.js';
import { getRestaurantSettings } from './settings.js';

const checkInEarlyMinutes = 15;

const addMinutes = (date: Date, minutes: number) => new Date(date.getTime() + minutes * 60_000);

type Visit = { id: string; partySize: number; endsAt: Date; hostCustomerId?: mongoose.Types.ObjectId | null };

const sessionSummary = (visit: Visit, customerId: string) => ({
  id: visit.id,
  partySize: visit.partySize,
  endsAt: visit.endsAt,
  isHost: String(visit.hostCustomerId) === customerId,
});

/** The session at the scanned table, or null if this customer is not part of it. */
export async function getMySession(qrToken: string, customerId: string) {
  const table = await findTableByQrToken(qrToken);
  const visit = await TableVisit.findOne({ _id: table.activeVisitId ?? null, status: 'seated' }).exec();
  if (!visit) return null;
  const isParticipant = await Cart.exists({ visitId: visit._id, 'participants.customerId': customerId }).exec();
  return isParticipant ? sessionSummary(visit, customerId) : null;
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
export async function checkIn(input: { qrToken: string; customer: { id: string; name: string } }, now = new Date()) {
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

  await mongoose.connection.transaction(async (transaction) => {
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

    await Cart.create(
      [
        {
          visitId: booking._id,
          tableId: table._id,
          hostCustomerId: customer.id,
          participants: [{ customerId: customer.id, displayName: customer.name, isHost: true, joinedAt: now }],
        },
      ],
      { session: transaction },
    );
  });

  notifyTableChanged(table.id);
  return sessionSummary(booking, customer.id);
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
