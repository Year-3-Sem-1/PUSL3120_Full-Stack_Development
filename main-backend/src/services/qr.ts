import { DiningTable } from '../model/dining.js';
import { HttpError } from '../utils/http-error.js';
import { tableState } from './table-display.js';

const qrTokenPattern = /^[A-Za-z0-9_-]{43}$/;

export async function findTableByQrToken(qrToken: string) {
  const table = qrTokenPattern.test(qrToken) ? await DiningTable.findOne({ qrToken }).exec() : null;
  if (!table) throw new HttpError(410, 'QR_EXPIRED');
  return table;
}

/**
 * Finds the table a scanned QR code belongs to. Read-only: scanning never
 * starts a session. Only returns what a stranger at the table may see.
 */
export async function getScannedTable(qrToken: string) {
  const table = await findTableByQrToken(qrToken);

  return {
    label: table.label,
    hall: table.hall,
    tableType: table.tableType,
    capacity: table.capacity,
    state: tableState(table),
  };
}
