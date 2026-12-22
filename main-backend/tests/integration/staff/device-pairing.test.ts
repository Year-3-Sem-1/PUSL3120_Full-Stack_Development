import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { Customer, DiningTable, RefreshToken, User } from '../../../src/model/index.js';
import { createStaff, customerToken, staffToken } from '../../helpers/accounts.js';
import { app, setUpTestApp } from '../../helpers/app.js';
import { createTable, deviceMe, pair } from '../../helpers/tables.js';

setUpTestApp('pairing', [User, Customer, RefreshToken, DiningTable]);

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

describe('listing tables for pairing', () => {
  it('lists active tables with their paired status for staff', async () => {
    const token = await staffToken();
    const active = await createTable();
    const inactive = await createTable({ isActive: false });

    const response = await request(app)
      .get('/api/table-display/tables')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const ids = response.body.tables.map((table: { id: string }) => table.id);
    expect(ids).toContain(active.id);
    expect(ids).not.toContain(inactive.id);
    expect(response.body.tables.find((table: { id: string }) => table.id === active.id)).toMatchObject({
      label: active.label,
      paired: false,
    });
  });

  it('rejects anonymous callers and customers', async () => {
    await request(app).get('/api/table-display/tables').expect(401);
    const token = await customerToken();
    await request(app).get('/api/table-display/tables').set('Authorization', `Bearer ${token}`).expect(403);
  });
});

describe('pairing a device', () => {
  it('lets kitchen and admin staff pair, returning the raw token once and storing only its hash', async () => {
    for (const role of ['kitchen', 'admin'] as const) {
      const table = await createTable();
      const response = await pair(await staffToken(role), { tableId: table.id }).expect(201);

      const { deviceToken } = response.body;
      expect(deviceToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(response.body.table).toMatchObject({ id: table.id, label: table.label, state: 'available' });

      const stored = await DiningTable.findById(table.id).select('+displayDevice.tokenHash').lean().exec();
      expect(stored?.displayDevice?.tokenHash).toBe(sha256(deviceToken));
      expect(JSON.stringify(stored)).not.toContain(deviceToken);
    }
  });

  it('does not expose the token hash in API responses', async () => {
    const token = await staffToken();
    const table = await createTable();
    const { body } = await pair(token, { tableId: table.id }).expect(201);
    const hash = sha256(body.deviceToken);

    const list = await request(app).get('/api/table-display/tables').set('Authorization', `Bearer ${token}`);
    const me = await deviceMe(body.deviceToken).expect(200);
    expect(JSON.stringify(list.body)).not.toContain(hash);
    expect(JSON.stringify(me.body)).not.toContain(hash);
  });

  it('rejects customers, anonymous callers, unknown and inactive tables', async () => {
    const table = await createTable();
    await pair('', { tableId: table.id }).expect(401);
    await pair(await customerToken(), { tableId: table.id }).expect(403);

    const token = await staffToken();
    await pair(token, { tableId: new mongoose.Types.ObjectId().toString() }).expect(404);
    await pair(token, { tableId: 'not-an-id' }).expect(400);
    const inactive = await createTable({ isActive: false });
    const response = await pair(token, { tableId: inactive.id }).expect(409);
    expect(response.body.error).toBe('TABLE_NOT_ACTIVE');
  });

  it('re-pairing a table signs the previous device out', async () => {
    const token = await staffToken();
    const table = await createTable();
    const first = await pair(token, { tableId: table.id }).expect(201);
    const second = await pair(token, { tableId: table.id }).expect(201);

    await deviceMe(first.body.deviceToken).expect(401);
    await deviceMe(second.body.deviceToken).expect(200);
  });

  it('moving a tablet to another table releases its old table', async () => {
    const token = await staffToken();
    const oldTable = await createTable();
    const newTable = await createTable();
    const first = await pair(token, { tableId: oldTable.id }).expect(201);

    await pair(token, { tableId: newTable.id, previousDeviceToken: first.body.deviceToken }).expect(201);

    expect((await DiningTable.findById(oldTable.id).exec())?.displayDevice).toBeNull();
    await deviceMe(first.body.deviceToken).expect(401);
  });
});

describe('qr staff session', () => {
  it('can be logged out after pairing so no staff session remains on the tablet', async () => {
    const staff = await createStaff('kitchen');
    const login = await request(app).post('/api/auth/qr/login').send(staff).expect(200);
    const cookie = String(login.headers['set-cookie']).split(';', 1)[0];
    expect(cookie.startsWith('tt_refresh_qr=')).toBe(true);

    await request(app).post('/api/auth/logout').set('Cookie', cookie).set('X-Restora-Client', 'qr').expect(204);
    await request(app).post('/api/auth/refresh').set('Cookie', cookie).set('X-Restora-Client', 'qr').expect(401);
  });
});
