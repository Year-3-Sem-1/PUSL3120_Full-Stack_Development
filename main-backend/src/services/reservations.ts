import { randomInt } from 'node:crypto';
import mongoose from 'mongoose';
import type { Mailer } from '../mail/mailer.js';
import { reservationCodeEmail } from '../mail/templates/reservation-code.js';
import { DiningTable, TableVisit } from '../model/dining.js';
import { HttpError } from '../utils/http-error.js';
import { createOtp, hashOtp, otpMatches, otpMaxAttempts } from './auth.js';
import { bookingsClash, fitsBookingHours } from './booking-rules.js';
import { getRestaurantSettings } from './settings.js';

export const holdMinutes = 10;

const addMinutes = (date: Date, minutes: number) => new Date(date.getTime() + minutes * 60_000);

type HoldInput = {
  tableId: string;
  customer: { id: string; name: string };
  partySize: number;
  startsAt: Date;
  codeHash: string;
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
    // This update comes first on purpose. If two people try to hold the same
    // table at once, MongoDB makes one of them start again, and on the second
    // try they see the other person's hold.
    const table = await DiningTable.findOneAndUpdate(
      { _id: input.tableId, tableType: 'reservable', isActive: true },
      { $inc: { holdCount: 1 } },
      { returnDocument: 'after', session: transaction },
    ).exec();
    if (!table) throw new HttpError(404, 'TABLE_NOT_FOUND');
    if (input.partySize > table.capacity) throw new HttpError(400, 'PARTY_TOO_LARGE');

    await TableVisit.deleteMany(
      {
        status: 'held',
        $or: [{ hostCustomerId: input.customer.id }, { tableId: table._id, heldUntil: { $lte: now } }],
      },
      { session: transaction },
    ).exec();

    const otherVisits = await TableVisit.find({
      tableId: table._id,
      status: { $in: ['held', 'reserved', 'seated'] },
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
          codeHash: input.codeHash,
          ...visit,
        },
      ],
      { session: transaction },
    );
    return held;
  });
}

/** Holds a table and emails the customer the code that confirms the booking. */
export async function startReservation(
  input: {
    tableId: string;
    customer: { id: string; name: string; email: string };
    partySize: number;
    startsAt: Date;
  },
  mailer: Mailer,
) {
  const code = createOtp();
  const held = await holdTable({ ...input, codeHash: hashOtp(input.customer.email, code) });

  try {
    const { timezone } = await getRestaurantSettings();
    await mailer.sendMailRequired(
      {
        to: input.customer.email,
        ...reservationCodeEmail({
          name: input.customer.name,
          code,
          startsAt: held.startsAt,
          partySize: held.partySize,
          timezone,
          expiresInMinutes: holdMinutes,
        }),
      },
      { type: 'reservation-code', visitId: held.id },
    );
  } catch {
    await TableVisit.deleteOne({ _id: held._id, status: 'held' }).exec();
    throw new HttpError(503, 'EMAIL_DELIVERY_FAILED');
  }

  return { id: held.id, startsAt: held.startsAt, endsAt: held.endsAt, heldUntil: held.heldUntil };
}

/** Turns a held table into a real booking if the code is right. */
export async function confirmReservation(input: {
  visitId: string;
  customer: { id: string; email: string };
  code: string;
}) {
  if (!mongoose.isObjectIdOrHexString(input.visitId)) throw new HttpError(400, 'INVALID_ID');
  const now = new Date();
  const myHold = {
    _id: input.visitId,
    hostCustomerId: input.customer.id,
    status: 'held' as const,
    heldUntil: { $gt: now },
  };

  const held = await TableVisit.findOneAndUpdate(
    { ...myHold, codeAttempts: { $lt: otpMaxAttempts } },
    { $inc: { codeAttempts: 1 } },
    { returnDocument: 'after' },
  )
    .select('+codeHash')
    .exec();
  if (!held) {
    if (await TableVisit.exists(myHold).exec()) throw new HttpError(429, 'OTP_ATTEMPTS_EXCEEDED');
    throw new HttpError(410, 'HOLD_EXPIRED');
  }
  if (!otpMatches(held.codeHash, input.customer.email, input.code)) throw new HttpError(400, 'INVALID_OTP');

  const reserved = await TableVisit.findOneAndUpdate(
    myHold,
    { $set: { status: 'reserved', heldUntil: null, codeHash: null } },
    { returnDocument: 'after' },
  ).exec();
  if (!reserved) throw new HttpError(410, 'HOLD_EXPIRED');

  return { id: reserved.id, startsAt: reserved.startsAt, endsAt: reserved.endsAt, partySize: reserved.partySize };
}
