import { randomInt } from 'node:crypto';
import mongoose from 'mongoose';
import { DiningTable, TableVisit } from '../model/dining.js';
import { HttpError } from '../utils/http-error.js';
import { bookingsClash, fitsBookingHours } from './booking-rules.js';
import { getRestaurantSettings } from './settings.js';

export const holdMinutes = 10;

const addMinutes = (date: Date, minutes: number) => new Date(date.getTime() + minutes * 60_000);

type HoldInput = {
  tableId: string;
  customer: { id: string; name: string };
  partySize: number;
  startsAt: Date;
};

/**
 * Keeps a table for a customer while they enter their emailed code. If they
 * were already holding another table, that one is released.
 */
export async function holdTable(input: HoldInput, now = new Date()) {
  if (!mongoose.isObjectIdOrHexString(input.tableId)) throw new HttpError(400, 'INVALID_ID');

  const settings = await getRestaurantSettings();
  const visit = { startsAt: input.startsAt, endsAt: addMinutes(input.startsAt, settings.defaultVisitMinutes) };
  if (visit.startsAt <= now) throw new HttpError(400, 'BOOKING_TIME_PASSED');
  if (!fitsBookingHours(visit, settings.bookingHours, settings.timezone)) {
    throw new HttpError(400, 'OUTSIDE_BOOKING_HOURS');
  }

  return mongoose.connection.transaction(async (transaction) => {
    const table = await DiningTable.findOneAndUpdate(
      { _id: input.tableId, tableType: 'reservable', isActive: true },
      { $inc: { holdCount: 1 } },
      { returnDocument: 'after', session: transaction },
    ).exec();
    if (!table) throw new HttpError(404, 'TABLE_NOT_FOUND');
    if (input.partySize > table.capacity) throw new HttpError(400, 'PARTY_TOO_LARGE');

    await TableVisit.deleteMany({ hostCustomerId: input.customer.id, status: 'held' }, { session: transaction }).exec();

    // A hold stops counting as soon as its time runs out.
    const otherVisits = await TableVisit.find({
      tableId: table._id,
      $or: [{ status: { $in: ['reserved', 'seated'] } }, { status: 'held', heldUntil: { $gt: now } }],
    })
      .session(transaction)
      .exec();
    if (otherVisits.some((other) => bookingsClash(other, visit))) throw new HttpError(409, 'TABLE_ALREADY_BOOKED');

    const [held] = await TableVisit.create(
      [
        {
          tableId: table._id,
          hostCustomerId: input.customer.id,
          hostName: input.customer.name,
          visitType: 'reservation',
          partySize: input.partySize,
          joinPin: String(randomInt(1000, 10_000)),
          status: 'held',
          heldUntil: addMinutes(now, holdMinutes),
          ...visit,
        },
      ],
      { session: transaction },
    );
    return held;
  });
}
