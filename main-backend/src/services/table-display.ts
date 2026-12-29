import { createHash, randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { DiningTable, TableVisit, type TableType } from '../model/dining.js';
import { localTime } from '../model/persistence.js';
import { HttpError } from '../utils/http-error.js';
import { getRestaurantSettings } from './settings.js';
import { ensureQrToken } from './table-qr.js';

// Device tokens use the same shape as refresh tokens: 32 random bytes, base64url.
const deviceTokenPattern = /^[A-Za-z0-9_-]{43}$/;
// The display polls every few seconds; writing lastSeenAt on every poll would
// be a database write per table every few seconds for no extra information.
const lastSeenWriteIntervalMs = 30_000;

const newDeviceToken = () => randomBytes(32).toString('base64url');
const hashDeviceToken = (token: string) => createHash('sha256').update(token).digest('hex');

export type TableDisplayState = 'inactive' | 'occupied' | 'cleaning' | 'available';

export interface DeviceTable {
  id: string;
  label: string;
  hall: string;
  tableType: TableType;
  capacity: number;
  isActive: boolean;
  state: TableDisplayState;
  qrToken: string | null;
  cleaningUntil: Date | null;
  /** Shown on the tablet to prove that someone starting a session is really at the table. */
  startCode: { code: string; expiresAt: Date } | null;
}

type TableDocument = {
  _id: mongoose.Types.ObjectId;
  label: string;
  hall: string;
  tableType: TableType;
  capacity: number;
  isActive?: boolean | null;
  activeVisitId?: mongoose.Types.ObjectId | null;
  qrToken?: string | null;
  cleaningUntil?: Date | null;
  startCode?: string | null;
  startCodeExpiresAt?: Date | null;
};

export function tableState(table: TableDocument, now = new Date()): TableDisplayState {
  if (!table.isActive) return 'inactive';
  if (table.activeVisitId) return 'occupied';
  if (table.cleaningUntil && table.cleaningUntil > now) return 'cleaning';
  return 'available';
}

/** The code to start a session at this table, unless there is none or its time ran out. */
export function currentStartCode({ startCode, startCodeExpiresAt }: TableDocument, now = new Date()) {
  if (!startCode || !startCodeExpiresAt || startCodeExpiresAt <= now) return null;
  return { code: startCode, expiresAt: startCodeExpiresAt };
}

function deviceTable(table: TableDocument, now = new Date()): DeviceTable {
  return {
    id: table._id.toString(),
    label: table.label,
    hall: table.hall,
    tableType: table.tableType,
    capacity: table.capacity,
    isActive: Boolean(table.isActive),
    state: tableState(table, now),
    qrToken: table.qrToken ?? null,
    cleaningUntil: table.cleaningUntil ?? null,
    startCode: currentStartCode(table, now),
  };
}

/** Active tables for the pairing dropdown, with whether each already has a device. */
export async function listPairableTables() {
  const tables = await DiningTable.find({ isActive: true }).sort({ tableType: 1, label: 1 }).exec();
  return tables.map((table) => ({
    id: table._id.toString(),
    label: table.label,
    hall: table.hall,
    tableType: table.tableType,
    capacity: table.capacity,
    paired: Boolean(table.displayDevice),
    pairedAt: table.displayDevice?.pairedAt ?? null,
  }));
}

/**
 * Pairs the calling tablet with a table and returns the raw device token. The
 * raw token is returned only here and never stored; the table keeps its hash.
 * Pairing replaces any existing device, which signs the old one out.
 *
 * A tablet that is already paired elsewhere can pass its current token so it
 * is released from the old table instead of leaving a stale pairing behind.
 */
export async function pairTableDevice(input: { tableId: string; staffUserId: string; previousDeviceToken?: string }) {
  if (!mongoose.isObjectIdOrHexString(input.tableId)) throw new HttpError(400, 'INVALID_ID');

  const deviceToken = newDeviceToken();
  const now = new Date();

  const table = await mongoose.connection.transaction(async (transaction) => {
    const updated = await DiningTable.findOneAndUpdate(
      { _id: input.tableId, isActive: true },
      {
        $set: {
          displayDevice: {
            tokenHash: hashDeviceToken(deviceToken),
            pairedAt: now,
            pairedByUserId: input.staffUserId,
            lastSeenAt: now,
          },
        },
      },
      { returnDocument: 'after', session: transaction, runValidators: true },
    ).exec();

    if (!updated) {
      const exists = await DiningTable.exists({ _id: input.tableId }).session(transaction).exec();
      throw exists ? new HttpError(409, 'TABLE_NOT_ACTIVE') : new HttpError(404, 'TABLE_NOT_FOUND');
    }

    if (input.previousDeviceToken && deviceTokenPattern.test(input.previousDeviceToken)) {
      await DiningTable.updateOne(
        { _id: { $ne: updated._id }, 'displayDevice.tokenHash': hashDeviceToken(input.previousDeviceToken) },
        { $set: { displayDevice: null } },
        { session: transaction },
      ).exec();
    }

    return updated;
  });

  return { deviceToken, table: deviceTable(table) };
}

/** Resolves a presented device token to its table, or null if it is not (or no longer) paired. */
export async function findTableByDeviceToken(presented: unknown) {
  if (typeof presented !== 'string' || !deviceTokenPattern.test(presented)) return null;
  const tokenHash = hashDeviceToken(presented);
  const table = await DiningTable.findOne({ 'displayDevice.tokenHash': tokenHash }).exec();
  if (!table?.displayDevice) return null;

  const now = new Date();
  if (now.getTime() - table.displayDevice.lastSeenAt.getTime() >= lastSeenWriteIntervalMs) {
    // Match on the hash so a re-pair that happened in between is not undone.
    await DiningTable.updateOne(
      { _id: table._id, 'displayDevice.tokenHash': tokenHash },
      { $set: { 'displayDevice.lastSeenAt': now } },
    ).exec();
  }

  const qrToken = await ensureQrToken(table, now);
  return {
    table: { ...deviceTable(table, now), qrToken },
    pairedAt: table.displayDevice.pairedAt,
  };
}

/** Today's current or next booking of a table. It never says who booked, because anyone can read the tablet. */
export async function todaysReservation(tableId: string, now = new Date()) {
  const { timezone } = await getRestaurantSettings();
  const next = await TableVisit.findOne({ tableId, status: 'reserved', endsAt: { $gt: now } })
    .sort({ startsAt: 1 })
    .exec();
  if (!next || localTime(next.startsAt, timezone).date !== localTime(now, timezone).date) return null;
  return { startsAt: next.startsAt, timezone };
}

/** Removes the paired device from a table. Its token stops working immediately. */
export async function unpairTableDevice(tableId: string) {
  if (!mongoose.isObjectIdOrHexString(tableId)) throw new HttpError(400, 'INVALID_ID');
  const result = await DiningTable.updateOne({ _id: tableId }, { $set: { displayDevice: null } }).exec();
  if (result.matchedCount === 0) throw new HttpError(404, 'TABLE_NOT_FOUND');
}
