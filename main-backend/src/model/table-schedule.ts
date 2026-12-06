import { createHash, randomBytes } from 'node:crypto';
import mongoose, { type ClientSession } from 'mongoose';
import { RestaurantSettings } from './accounts.js';
import { DiningTable, TableVisit, type DiningTableDocument, type TableVisitDocument } from './dining.js';
import type { Id } from './fields.js';
import { Cart, Checkout } from './ordering.js';
import { localTime, requireRule } from './persistence.js';

const holdingStatuses = ['reserved', 'seated', 'cleaning'] as const;
const tokenHash = (value: string) => createHash('sha256').update(value).digest('hex');

type SlotInput = { startsAt: Date; durationMinutes: number; partySize: number };
type VisitInput = { tableId: Id; visitId: Id };

export async function lockTable(tableId: Id, session: ClientSession) {
  const table = await DiningTable.findOneAndUpdate({ _id: tableId }, {
    $inc: { scheduleRevision: 1, __v: 1 },
  }, { returnDocument: 'after', session });
  requireRule(table, 'TABLE_NOT_FOUND');
  return table;
}

async function scheduleTimes({ startsAt, durationMinutes, partySize, table, session, visit }: SlotInput & {
  table: DiningTableDocument; session: ClientSession; visit?: TableVisitDocument;
}) {
  const settings = await RestaurantSettings.findById('restaurant').session(session);
  requireRule(settings, 'MISSING_RESTAURANT_SETTINGS');
  requireRule(table.enabled && Number.isInteger(partySize) && partySize >= 1 && partySize <= table.capacity,
    'TABLE_NOT_SUITABLE');
  requireRule(Number.isInteger(durationMinutes) && durationMinutes >= settings.minReservationMinutes
    && durationMinutes <= settings.maxReservationMinutes, 'INVALID_DURATION');
  requireRule(startsAt instanceof Date && Number.isFinite(startsAt.getTime()), 'INVALID_START');

  const cleaningBufferMinutes = visit?.cleaningBufferMinutes ?? settings.cleaningBufferMinutes;
  const plannedEndAt = new Date(startsAt.getTime() + durationMinutes * 60_000);
  const blockedUntil = new Date(plannedEndAt.getTime() + cleaningBufferMinutes * 60_000);
  const localStart = localTime(startsAt, settings.timezone);
  const localEnd = localTime(new Date(blockedUntil.getTime() - 1), settings.timezone);
  requireRule(localStart.date === localEnd.date && settings.bookingHours.some((window) => (
    window.weekday === localStart.weekday && window.startMinute <= localStart.minute && localEnd.minute < window.endMinute
  )), 'OUTSIDE_BOOKING_HOURS');

  const overlap = await TableVisit.exists({
    tableId: table.id,
    ...(visit && { _id: { $ne: visit.id } }),
    status: { $in: holdingStatuses },
    startsAt: { $lt: blockedUntil },
    blockedUntil: { $gt: startsAt },
  }).session(session);
  requireRule(!overlap, 'TABLE_TIME_CONFLICT');
  return { plannedEndAt, blockedUntil, cleaningBufferMinutes };
}

async function activate(table: DiningTableDocument, visit: TableVisitDocument, staffId: Id, now: Date, session: ClientSession) {
  requireRule(table.enabled && !table.activeVisitId, 'TABLE_NOT_READY');
  requireRule(visit.partySize <= table.capacity && staffId, 'TABLE_NOT_SUITABLE');
  const qrToken = randomBytes(32).toString('base64url');
  visit.set({
    status: 'seated', seatedAt: now, seatedBy: staffId,
    qrTokenHash: tokenHash(qrToken), qrExpiresAt: new Date(now.getTime() + 24 * 60 * 60_000),
  });
  await visit.save({ session });
  table.activeVisitId = visit._id;
  await table.save({ session });
  return { visit, qrToken };
}

export function reserveTable({ tableId, customerId, startsAt, durationMinutes, partySize }: SlotInput & {
  tableId: Id; customerId: Id;
}) {
  return mongoose.connection.transaction(async (session) => {
    requireRule(startsAt instanceof Date && startsAt > new Date(), 'INVALID_START');
    const table = await lockTable(tableId, session);
    const times = await scheduleTimes({ startsAt, durationMinutes, partySize, table, session });
    return new TableVisit({ ...times, tableId, customerId, partySize, startsAt, source: 'reservation', status: 'reserved' })
      .save({ session });
  });
}

export function seatWalkIn({ tableId, staffId, partySize, durationMinutes }: Omit<SlotInput, 'startsAt'> & {
  tableId: Id; staffId: Id;
}) {
  return mongoose.connection.transaction(async (session) => {
    const now = new Date();
    const table = await lockTable(tableId, session);
    requireRule(!table.activeVisitId, 'TABLE_NOT_READY');
    const times = await scheduleTimes({ startsAt: now, durationMinutes, partySize, table, session });
    const visit = new TableVisit({ ...times, tableId, partySize, startsAt: now, source: 'walk-in' });
    return activate(table, visit, staffId, now, session);
  });
}

export function checkInReservation({ tableId, visitId, staffId }: VisitInput & { staffId: Id }) {
  return mongoose.connection.transaction(async (session) => {
    const now = new Date();
    const table = await lockTable(tableId, session);
    const visit = await TableVisit.findOne({ _id: visitId, tableId, status: 'reserved' }).session(session);
    requireRule(visit && now >= visit.startsAt && now < visit.plannedEndAt, 'RESERVATION_NOT_CHECKABLE');
    return activate(table, visit, staffId, now, session);
  });
}

export function reviseVisit({ tableId, visitId, startsAt, partySize, durationMinutes }: VisitInput & SlotInput) {
  return mongoose.connection.transaction(async (session) => {
    const table = await lockTable(tableId, session);
    const visit = await TableVisit.findOne({ _id: visitId, tableId, status: { $in: ['reserved', 'seated'] } })
      .session(session);
    requireRule(visit, 'VISIT_NOT_EDITABLE');
    const seated = visit.status === 'seated';
    const start = seated ? visit.startsAt : startsAt;
    const size = seated ? visit.partySize : partySize;
    requireRule(seated || (start instanceof Date && start > new Date()), 'INVALID_START');
    const times = await scheduleTimes({ startsAt: start, durationMinutes, partySize: size, table, session, visit });
    requireRule(!seated || times.plannedEndAt > new Date(), 'INVALID_END');
    visit.set({ ...times, startsAt: start, partySize: size });
    return visit.save({ session });
  });
}

export function moveReservation({ fromTableId, toTableId, visitId, startsAt, partySize, durationMinutes }: SlotInput & {
  fromTableId: Id; toTableId: Id; visitId: Id;
}) {
  return mongoose.connection.transaction(async (session) => {
    requireRule(String(fromTableId) !== String(toTableId), 'USE_SAME_TABLE_REVISION');
    const tables = new Map<string, DiningTableDocument>();
    for (const id of [String(fromTableId), String(toTableId)].sort()) {
      tables.set(id, await lockTable(id, session));
    }
    const visit = await TableVisit.findOne({ _id: visitId, tableId: fromTableId, status: 'reserved' }).session(session);
    requireRule(visit, 'VISIT_NOT_EDITABLE');
    requireRule(startsAt instanceof Date && startsAt > new Date(), 'INVALID_START');
    const table = tables.get(String(toTableId));
    requireRule(table, 'TABLE_NOT_FOUND');
    const times = await scheduleTimes({ startsAt, durationMinutes, partySize, table, session, visit });
    visit.set({ ...times, tableId: table.id, startsAt, partySize });
    return visit.save({ session });
  });
}

export function cancelReservation({ tableId, visitId, noShow = false }: VisitInput & { noShow?: boolean }) {
  return mongoose.connection.transaction(async (session) => {
    await lockTable(tableId, session);
    const visit = await TableVisit.findOne({ _id: visitId, tableId, status: 'reserved' }).session(session);
    requireRule(visit && (!noShow || visit.startsAt <= new Date()), 'RESERVATION_NOT_CANCELLABLE');
    visit.status = noShow ? 'no-show' : 'cancelled';
    return visit.save({ session });
  });
}

export function departTable({ tableId, visitId }: VisitInput) {
  return mongoose.connection.transaction(async (session) => {
    const table = await lockTable(tableId, session);
    requireRule(table.activeVisitId?.equals(visitId), 'VISIT_NOT_ACTIVE');
    const visit = await TableVisit.findOne({ _id: visitId, status: 'seated' }).select('+qrTokenHash').session(session);
    requireRule(visit, 'VISIT_NOT_SEATED');
    const now = new Date();
    visit.set({ status: 'cleaning', departedAt: now, qrTokenHash: undefined, qrExpiresAt: undefined });
    await visit.save({ session });
    const cart = await Cart.findOne({ visitId }).select('+inviteTokenHash').session(session);
    if (cart) {
      if (cart.currentCheckoutId) {
        await Checkout.updateOne({ _id: cart.currentCheckoutId, status: 'open' }, {
          $set: { status: 'invalidated', invalidationReason: 'visit-ended', invalidatedAt: now }, $inc: { __v: 1 },
        }, { session });
      }
      cart.set({ status: 'closed', currentCheckoutId: undefined, inviteTokenHash: undefined, inviteExpiresAt: undefined });
      await cart.save({ session });
    }
    return visit;
  });
}

export function markTableClean({ tableId, visitId }: VisitInput) {
  return mongoose.connection.transaction(async (session) => {
    const table = await lockTable(tableId, session);
    requireRule(table.activeVisitId?.equals(visitId), 'VISIT_NOT_ACTIVE');
    const visit = await TableVisit.findOne({ _id: visitId, status: 'cleaning' }).session(session);
    requireRule(visit, 'VISIT_NOT_CLEANING');
    visit.set({ status: 'closed', cleanedAt: new Date() });
    await visit.save({ session });
    table.activeVisitId = undefined;
    await table.save({ session });
    return visit;
  });
}

export function findVisitByQr(token: string) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return Promise.resolve(null);
  return TableVisit.findOne({ status: 'seated', qrTokenHash: tokenHash(token), qrExpiresAt: { $gt: new Date() } })
    .select('tableId status').lean().exec();
}
