import { randomInt } from 'node:crypto';
import mongoose, { type ClientSession } from 'mongoose';
import type { Mailer } from '../mail/mailer.js';
import { reservationCodeEmail } from '../mail/templates/reservation-code.js';
import { DiningTable, TableVisit } from '../model/dining.js';
import { notifyTableChanged } from '../sockets/index.js';
import { HttpError } from '../utils/http-error.js';
import { createOtp, hashOtp, otpMatches, otpMaxAttempts, otpResendCooldownMs } from './auth.js';
import { bookingDays, bookingsClash, fitsBookingHours, isTooFarAhead } from './booking-rules.js';
import { getRestaurantSettings } from './settings.js';

export const holdMinutes = 10;

const addMinutes = (date: Date, minutes: number) => new Date(date.getTime() + minutes * 60_000);

/** The start and end of a visit, if customers may book that time. */
async function bookableVisit(startsAt: Date, now: Date) {
  const settings = await getRestaurantSettings();
  const visit = { startsAt, endsAt: addMinutes(startsAt, settings.defaultVisitMinutes) };
  if (startsAt <= now) throw new HttpError(400, 'BOOKING_TIME_PASSED');
  if (isTooFarAhead(startsAt, now, settings.timezone)) throw new HttpError(400, 'BOOKING_TOO_FAR_AHEAD');
  if (!fitsBookingHours(visit, settings.bookingHours, settings.timezone)) {
    throw new HttpError(400, 'OUTSIDE_BOOKING_HOURS');
  }
  return visit;
}

/** True if guests or cleaning keep a table from being free. Guests who stay late have it until they leave. */
function isTaken(
  other: { status: string; startsAt: Date; endsAt: Date },
  visit: { startsAt: Date; endsAt: Date },
  now: Date,
) {
  const isLate = other.status === 'seated' && other.endsAt < now;
  return bookingsClash({ startsAt: other.startsAt, endsAt: isLate ? now : other.endsAt }, visit);
}

const isStillCleaning = (table: { cleaningUntil?: Date | null }, startsAt: Date) =>
  Boolean(table.cleaningUntil && table.cleaningUntil > startsAt);

/** The days and times customers can choose from. Tables may still be taken. */
export async function listBookingTimes(now = new Date()) {
  const { timezone, bookingHours, defaultVisitMinutes } = await getRestaurantSettings();
  return { timezone, days: bookingDays(now, defaultVisitMinutes, bookingHours, timezone) };
}

/**
 * Tables big enough for the party that nobody else has at that time, smallest
 * first. While changing a booking, the customer's old one doesn't count as taken.
 */
export async function findFreeTables(
  input: { customerId: string; startsAt: Date; partySize: number; changingId?: string },
  now = new Date(),
) {
  const visit = await bookableVisit(input.startsAt, now);
  const tables = await DiningTable.find({
    tableType: 'reservable',
    isActive: true,
    capacity: { $gte: input.partySize },
  })
    .sort({ capacity: 1, label: 1 })
    .exec();

  // The customer's own hold is left out: picking another table releases it.
  const otherVisits = await TableVisit.find({
    tableId: { $in: tables.map((table) => table._id) },
    $or: [
      { status: { $in: ['reserved', 'seated'] } },
      { status: 'held', heldUntil: { $gt: now }, hostCustomerId: { $ne: input.customerId } },
    ],
  }).exec();
  const isChanging = (other: (typeof otherVisits)[number]) =>
    other.id === input.changingId && String(other.hostCustomerId) === input.customerId;
  const clashing = otherVisits.filter((other) => !isChanging(other) && isTaken(other, visit, now));
  const takenTableIds = new Set(clashing.map((other) => String(other.tableId)));

  return tables
    .filter((table) => !takenTableIds.has(table.id) && !isStillCleaning(table, visit.startsAt))
    .map(({ id, label, hall, capacity }) => ({ id, label, hall, capacity }));
}

/**
 * Makes sure this customer can have the table, inside a transaction. Any table
 * they were holding is released.
 */
async function claimTable(
  input: { tableId: string; customerId: string; partySize: number; changingId?: string },
  visit: { startsAt: Date; endsAt: Date },
  now: Date,
  transaction: ClientSession,
) {
  // This update comes first on purpose. If two people try to take the same
  // table at once, MongoDB makes one of them start again, and on the second
  // try they see that the other person has it.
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
      $or: [{ hostCustomerId: input.customerId }, { tableId: table._id, heldUntil: { $lte: now } }],
    },
    { session: transaction },
  ).exec();

  const otherVisits = await TableVisit.find({
    _id: { $ne: input.changingId ?? null },
    tableId: table._id,
    status: { $in: ['held', 'reserved', 'seated'] },
  })
    .session(transaction)
    .exec();
  if (isStillCleaning(table, visit.startsAt) || otherVisits.some((other) => isTaken(other, visit, now))) {
    throw new HttpError(409, 'TABLE_ALREADY_BOOKED');
  }
  return table;
}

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
  const visit = await bookableVisit(input.startsAt, now);

  return mongoose.connection.transaction(async (transaction) => {
    const customerId = input.customer.id;
    const table = await claimTable({ ...input, customerId }, visit, now, transaction);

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
          codeSentAt: now,
          ...visit,
        },
      ],
      { session: transaction },
    );
    return held;
  });
}

type Customer = { id: string; name: string; email: string };

async function emailCode(
  customer: Customer,
  visit: { id: string; startsAt: Date; partySize: number },
  code: string,
  expiresInMinutes: number,
  mailer: Mailer,
) {
  const { timezone } = await getRestaurantSettings();
  const { startsAt, partySize } = visit;
  await mailer.sendMailRequired(
    {
      to: customer.email,
      ...reservationCodeEmail({ name: customer.name, code, startsAt, partySize, timezone, expiresInMinutes }),
    },
    { type: 'reservation-code', visitId: visit.id },
  );
}

/** Matches this customer's hold, as long as its time hasn't run out. */
const activeHold = (visitId: string, customerId: string, now: Date) => ({
  _id: visitId,
  hostCustomerId: customerId,
  status: 'held' as const,
  heldUntil: { $gt: now },
});

/** Holds a table and emails the customer the code that confirms the booking. */
export async function startReservation(
  input: { tableId: string; customer: Customer; partySize: number; startsAt: Date },
  mailer: Mailer,
) {
  const code = createOtp();
  const held = await holdTable({ ...input, codeHash: hashOtp(input.customer.email, code) });
  notifyTableChanged(input.tableId);

  try {
    await emailCode(input.customer, held, code, holdMinutes, mailer);
  } catch {
    await TableVisit.deleteOne({ _id: held._id, status: 'held' }).exec();
    notifyTableChanged(input.tableId);
    throw new HttpError(503, 'EMAIL_DELIVERY_FAILED');
  }

  return { id: held.id, startsAt: held.startsAt, endsAt: held.endsAt, heldUntil: held.heldUntil };
}

/** Emails a new code for a held table. The old code stops working, but the hold is not made longer. */
export async function resendReservationCode(input: { visitId: string; customer: Customer }, mailer: Mailer) {
  if (!mongoose.isObjectIdOrHexString(input.visitId)) throw new HttpError(400, 'INVALID_ID');
  const now = new Date();
  const myHold = activeHold(input.visitId, input.customer.id, now);
  const code = createOtp();
  const codeHash = hashOtp(input.customer.email, code);

  // Checking the last send time and saving the new code happen in one step, so
  // pressing the button twice quickly sends only one email. This returns the
  // hold as it was before, in case the old code has to be put back.
  const before = await TableVisit.findOneAndUpdate(
    { ...myHold, codeSentAt: { $lte: new Date(now.getTime() - otpResendCooldownMs) } },
    { $set: { codeHash, codeAttempts: 0, codeSentAt: now } },
    { returnDocument: 'before' },
  )
    .select('+codeHash')
    .exec();
  if (!before?.heldUntil) {
    if (await TableVisit.exists(myHold).exec()) throw new HttpError(429, 'OTP_RESEND_TOO_SOON');
    throw new HttpError(410, 'HOLD_EXPIRED');
  }

  try {
    // Round down, so the email never promises more time than is left.
    const minutesLeft = Math.floor((before.heldUntil.getTime() - now.getTime()) / 60_000);
    await emailCode(input.customer, before, code, Math.max(1, minutesLeft), mailer);
  } catch {
    // The new code never arrived, so let the customer keep using the old one.
    const { codeHash: oldHash, codeAttempts, codeSentAt } = before;
    await TableVisit.updateOne(
      { _id: before._id, codeHash },
      { $set: { codeHash: oldHash, codeAttempts, codeSentAt } },
    ).exec();
    throw new HttpError(503, 'EMAIL_DELIVERY_FAILED');
  }
}

type BookedVisit = { id: string; startsAt: Date; endsAt: Date; partySize: number };

const bookingSummary = ({ id, startsAt, endsAt, partySize }: BookedVisit) => ({ id, startsAt, endsAt, partySize });

/** Turns a held table into a real booking if the code is right. */
export async function confirmReservation(input: {
  visitId: string;
  customer: { id: string; email: string };
  code: string;
}) {
  if (!mongoose.isObjectIdOrHexString(input.visitId)) throw new HttpError(400, 'INVALID_ID');
  const myHold = activeHold(input.visitId, input.customer.id, new Date());

  const held = await TableVisit.findOneAndUpdate(
    { ...myHold, codeAttempts: { $lt: otpMaxAttempts } },
    { $inc: { codeAttempts: 1 } },
    { returnDocument: 'after' },
  )
    .select('+codeHash')
    .exec();
  if (!held) {
    if (await TableVisit.exists(myHold).exec()) throw new HttpError(429, 'OTP_ATTEMPTS_EXCEEDED');
    // The first try may have worked even though its answer never arrived.
    const booked = await TableVisit.findOne({
      _id: input.visitId,
      hostCustomerId: input.customer.id,
      status: 'reserved',
    }).exec();
    if (booked) return bookingSummary(booked);
    throw new HttpError(410, 'HOLD_EXPIRED');
  }
  if (!otpMatches(held.codeHash, input.customer.email, input.code)) throw new HttpError(400, 'INVALID_OTP');

  const reserved = await TableVisit.findOneAndUpdate(
    myHold,
    { $set: { status: 'reserved', heldUntil: null, codeHash: null } },
    { returnDocument: 'after' },
  ).exec();
  if (!reserved) throw new HttpError(410, 'HOLD_EXPIRED');
  notifyTableChanged(String(reserved.tableId));

  return bookingSummary(reserved);
}

/** The customer's bookings that aren't over yet, soonest first. */
export async function listMyReservations(customerId: string, now = new Date()) {
  const { timezone } = await getRestaurantSettings();
  const visits = await TableVisit.find({ hostCustomerId: customerId, status: 'reserved', endsAt: { $gt: now } })
    .sort({ startsAt: 1 })
    .exec();
  const tables = await DiningTable.find({ _id: { $in: visits.map((visit) => visit.tableId) } }).exec();
  const tablesById = new Map(tables.map(({ id, label, hall, capacity }) => [id, { id, label, hall, capacity }]));

  return {
    timezone,
    reservations: visits.map((visit) => ({
      ...bookingSummary(visit),
      table: tablesById.get(String(visit.tableId)) ?? null,
      canChange: visit.startsAt > now,
    })),
  };
}

/** Matches this customer's booking until it starts. After that it can't be changed or cancelled. */
const upcomingBooking = (visitId: string, customerId: string, now: Date) => ({
  _id: visitId,
  hostCustomerId: customerId,
  status: 'reserved' as const,
  startsAt: { $gt: now },
});

/** Moves a booking to another time, table or party size. If that isn't possible, the old booking stays. */
export async function changeReservation(
  input: { visitId: string; customerId: string; tableId: string; partySize: number; startsAt: Date },
  now = new Date(),
) {
  const { visitId, customerId, tableId, partySize } = input;
  if (![visitId, tableId].every((id) => mongoose.isObjectIdOrHexString(id))) throw new HttpError(400, 'INVALID_ID');
  const visit = await bookableVisit(input.startsAt, now);
  const myBooking = upcomingBooking(visitId, customerId, now);
  if (!(await TableVisit.exists(myBooking).exec())) throw new HttpError(409, 'BOOKING_NOT_CHANGEABLE');

  const oldTableId = await mongoose.connection.transaction(async (transaction) => {
    const table = await claimTable({ tableId, customerId, partySize, changingId: visitId }, visit, now, transaction);
    const before = await TableVisit.findOneAndUpdate(
      myBooking,
      { $set: { tableId: table._id, partySize, ...visit, warningEmailSentAt: null } },
      { returnDocument: 'before', session: transaction },
    ).exec();
    if (!before) throw new HttpError(409, 'BOOKING_NOT_CHANGEABLE');
    return String(before.tableId);
  });

  for (const id of new Set([oldTableId, tableId])) notifyTableChanged(id);
  return bookingSummary({ id: visitId, partySize, ...visit });
}

/** Cancels a booking, which frees its table. Cancelling twice is fine. */
export async function cancelReservation(input: { visitId: string; customerId: string }, now = new Date()) {
  const { visitId, customerId } = input;
  if (!mongoose.isObjectIdOrHexString(visitId)) throw new HttpError(400, 'INVALID_ID');

  const cancelled = await TableVisit.findOneAndUpdate(upcomingBooking(visitId, customerId, now), {
    $set: { status: 'cancelled', cancelledReason: 'Cancelled by customer' },
  }).exec();
  if (cancelled) return notifyTableChanged(String(cancelled.tableId));

  const isCancelled = await TableVisit.exists({ _id: visitId, hostCustomerId: customerId, status: 'cancelled' }).exec();
  if (!isCancelled) throw new HttpError(409, 'BOOKING_NOT_CHANGEABLE');
}
