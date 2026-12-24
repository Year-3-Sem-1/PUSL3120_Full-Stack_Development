import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { DiningTable, TableVisit } from '../../../src/model/index.js';
import { app, setUpTestApp } from '../../helpers/app.js';
import { createTable } from '../../helpers/tables.js';

setUpTestApp('qr_scan', [DiningTable]);

const newToken = () => randomBytes(32).toString('base64url');
const scan = (qrToken: string) => request(app).get(`/api/qr/${qrToken}`);

async function createScannableTable(overrides: Record<string, unknown> = {}) {
  const qrToken = newToken();
  return { table: await createTable({ qrToken, ...overrides }), qrToken };
}

describe('scanning a table QR code', () => {
  it('shows the table without a login, and nothing private', async () => {
    const { table, qrToken } = await createScannableTable({ tableType: 'reservable' });

    const { body } = await scan(qrToken).expect(200);

    // toEqual fails on extra fields, so a leaked id or PIN would be caught.
    expect(body).toEqual({
      table: { label: table.label, hall: 'Main hall', tableType: 'reservable', capacity: 4, state: 'available' },
    });
  });

  it('does not start a session or use up the token', async () => {
    const { table, qrToken } = await createScannableTable();

    await scan(qrToken).expect(200);
    await scan(qrToken).expect(200);

    const stored = await DiningTable.findById(table.id).lean().exec();
    expect(stored?.activeVisitId).toBeNull();
    expect(stored?.qrToken).toBe(qrToken);
    expect(await TableVisit.countDocuments({ tableId: table._id })).toBe(0);
  });

  it('still works during a session, so friends can scan to join', async () => {
    const { qrToken } = await createScannableTable({ activeVisitId: new mongoose.Types.ObjectId() });

    const { body } = await scan(qrToken).expect(200);
    expect(body.table.state).toBe('occupied');
  });

  it('reports a table that is out of service', async () => {
    const { qrToken } = await createScannableTable({ isActive: false });

    const { body } = await scan(qrToken).expect(200);
    expect(body.table.state).toBe('inactive');
  });

  it('rejects a token that has been replaced', async () => {
    const { table, qrToken: oldToken } = await createScannableTable();
    await DiningTable.updateOne({ _id: table._id }, { $set: { qrToken: newToken() } }).exec();

    const { body } = await scan(oldToken).expect(410);
    expect(body.error).toBe('QR_EXPIRED');
  });

  it('rejects unknown and malformed tokens', async () => {
    await scan(newToken()).expect(410);
    await scan('not-a-token').expect(410);
  });
});
