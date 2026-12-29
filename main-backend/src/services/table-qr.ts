import { randomBytes } from 'node:crypto';
import type mongoose from 'mongoose';
import { DiningTable } from '../model/dining.js';
import { cleaningMinutes } from './booking-rules.js';

const newQrToken = () => randomBytes(32).toString('base64url');

/** What changes on a table when its session ends. The old QR stops working, and a new one comes after cleaning. */
export const startCleaning = (now: Date) => ({
  activeVisitId: null,
  qrToken: null,
  qrTokenIssuedAt: null,
  cleaningUntil: new Date(now.getTime() + cleaningMinutes * 60_000),
});

type QrTableFields = {
  _id: mongoose.Types.ObjectId;
  isActive?: boolean | null;
  qrToken?: string | null;
  cleaningUntil?: Date | null;
};

export function needsQrToken(table: QrTableFields, now = new Date()) {
  if (!table.isActive) return false;
  if (table.qrToken) return false;
  return !table.cleaningUntil || table.cleaningUntil <= now;
}

/**
 * Returns the table's current QR token, issuing one first if the table needs it.
 * Returns null while the table is being cleaned or is out of service.
 * Issuing is "lazy": it happens when someone reads the table, not on a timer,
 * so nothing is lost if the server restarts.
 */
export async function ensureQrToken(table: QrTableFields, now = new Date()): Promise<string | null> {
  if (!needsQrToken(table, now)) return table.qrToken ?? null;

  // Only succeeds if the table STILL has no token. If two requests get here at
  // the same moment, the first one sets the token and the second matches nothing.
  const issued = await DiningTable.findOneAndUpdate(
    {
      _id: table._id,
      isActive: true,
      qrToken: null,
      $or: [{ cleaningUntil: null }, { cleaningUntil: { $lte: now } }],
    },
    { $set: { qrToken: newQrToken(), qrTokenIssuedAt: now, cleaningUntil: null } },
    { returnDocument: 'after' },
  ).exec();
  if (issued) return issued.qrToken ?? null;

  const current = await DiningTable.findById(table._id).select('qrToken').exec();
  return current?.qrToken ?? null;
}
