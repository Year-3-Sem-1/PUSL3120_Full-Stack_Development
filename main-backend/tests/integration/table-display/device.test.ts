import mongoose from 'mongoose';
import request from 'supertest';
import { Customer, DiningTable, RefreshToken, User } from '../../../src/model/index.js';
import { ensureQrToken } from '../../../src/services/table-qr.js';
import { staffToken } from '../../helpers/accounts.js';
import { app, setUpTestApp } from '../../helpers/app.js';
import { createTable, deviceMe, pair } from '../../helpers/tables.js';

setUpTestApp('device', [User, Customer, RefreshToken, DiningTable]);

describe('device authentication', () => {
  it('returns the paired table for a valid device token', async () => {
    const table = await createTable({ tableType: 'reservable' });
    const { body } = await pair(await staffToken(), { tableId: table.id }).expect(201);

    const response = await deviceMe(body.deviceToken).expect(200);
    expect(response.body.table).toMatchObject({
      id: table.id,
      label: table.label,
      tableType: 'reservable',
      state: 'available',
    });
  });

  it('rejects missing, malformed and unknown device tokens', async () => {
    await request(app).get('/api/table-display/me').expect(401);
    await deviceMe('short').expect(401);
    const response = await deviceMe('A'.repeat(43)).expect(401);
    expect(response.body.error).toBe('DEVICE_NOT_PAIRED');
  });

  it('does not accept a staff access token as a device token', async () => {
    const token = await staffToken();
    await request(app).get('/api/table-display/me').set('Authorization', `Bearer ${token}`).expect(401);
  });

  it('reports inactive tables as inactive', async () => {
    const table = await createTable();
    const { body } = await pair(await staffToken(), { tableId: table.id }).expect(201);
    await DiningTable.updateOne({ _id: table._id }, { $set: { isActive: false } }).exec();

    const response = await deviceMe(body.deviceToken).expect(200);
    expect(response.body.table.state).toBe('inactive');
  });
});

describe('table QR tokens', () => {
  // Creates a table and pairs a device to it, returning both.
  async function pairedTable(overrides: Record<string, unknown> = {}) {
    const table = await createTable(overrides);
    const { body } = await pair(await staffToken(), { tableId: table.id }).expect(201);
    return { table, deviceToken: body.deviceToken as string };
  }

  it('issues a QR token on the first device check and keeps it on later checks', async () => {
    const { table, deviceToken } = await pairedTable();

    const first = await deviceMe(deviceToken).expect(200);
    expect(first.body.table).toMatchObject({ state: 'available', cleaningUntil: null });
    expect(first.body.table.qrToken).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const second = await deviceMe(deviceToken).expect(200);
    expect(second.body.table.qrToken).toBe(first.body.table.qrToken);

    const stored = await DiningTable.findById(table.id).lean().exec();
    expect(stored?.qrToken).toBe(first.body.table.qrToken);
    expect(stored?.qrTokenIssuedAt).toBeInstanceOf(Date);
  });

  it('shows the cleaning state and no QR while the table is being cleaned', async () => {
    const cleaningUntil = new Date(Date.now() + 10 * 60_000);
    const { deviceToken } = await pairedTable({ cleaningUntil });

    const { body } = await deviceMe(deviceToken).expect(200);
    expect(body.table).toMatchObject({
      state: 'cleaning',
      qrToken: null,
      cleaningUntil: cleaningUntil.toISOString(),
    });
  });

  it('issues a new, different token once cleaning has finished', async () => {
    const { table, deviceToken } = await pairedTable();
    const oldToken = (await deviceMe(deviceToken).expect(200)).body.table.qrToken;

    // Simulate a session that ended and whose cleaning time has just passed.
    await DiningTable.updateOne(
      { _id: table._id },
      { $set: { qrToken: null, cleaningUntil: new Date(Date.now() - 1_000) } },
    ).exec();

    const { body } = await deviceMe(deviceToken).expect(200);
    expect(body.table.state).toBe('available');
    expect(body.table.qrToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(body.table.qrToken).not.toBe(oldToken);

    const stored = await DiningTable.findById(table.id).lean().exec();
    expect(stored?.cleaningUntil).toBeNull();
  });

  it('keeps the same QR token while a session is in progress', async () => {
    const { table, deviceToken } = await pairedTable();
    const token = (await deviceMe(deviceToken).expect(200)).body.table.qrToken;

    await DiningTable.updateOne({ _id: table._id }, { $set: { activeVisitId: new mongoose.Types.ObjectId() } }).exec();

    const { body } = await deviceMe(deviceToken).expect(200);
    expect(body.table).toMatchObject({ state: 'occupied', qrToken: token });
  });

  it('does not issue a QR token for a table that is out of service', async () => {
    const { table, deviceToken } = await pairedTable();
    await DiningTable.updateOne({ _id: table._id }, { $set: { isActive: false } }).exec();

    const { body } = await deviceMe(deviceToken).expect(200);
    expect(body.table).toMatchObject({ state: 'inactive', qrToken: null });
  });

  it('issues exactly one token when two requests race for the same table', async () => {
    const table = await createTable();

    // Both calls start before either finishes, like two simultaneous requests.
    const [first, second] = await Promise.all([ensureQrToken(table), ensureQrToken(table)]);

    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(second).toBe(first);
    const stored = await DiningTable.findById(table.id).lean().exec();
    expect(stored?.qrToken).toBe(first);
  });
});
