import { createHash, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/database.js';
import { loadConfig } from '../../src/config/env.js';
import { Customer, DiningTable, RefreshToken, User } from '../../src/model/index.js';
import { hashPassword } from '../../src/utils/password.js';
import { ensureQrToken } from '../../src/services/table-qr.js';

const config = loadConfig();
const databaseName = `rs_td_${process.pid}_${Date.now()}`;

function withDatabase(uri: string, name: string) {
  const [base, query] = uri.split('?');
  const schemeEnd = base.indexOf('://') + 3;
  const pathStart = base.indexOf('/', schemeEnd);
  const root = pathStart === -1 ? base : base.slice(0, pathStart);
  return `${root}/${name}${query ? `?${query}` : ''}`;
}

const PASSWORD = 'CorrectHorse9Battery';
let app: ReturnType<typeof createApp>;
let passwordHash: string;

const uniqueEmail = (label: string) => `${label}-${randomUUID()}@example.test`;
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

async function createStaff(role: 'admin' | 'kitchen') {
  const email = uniqueEmail(role);
  await User.create({ name: `Test ${role}`, email, passwordHash, role });
  return email;
}

async function qrLogin(email: string) {
  const response = await request(app).post('/api/auth/qr/login').send({ email, password: PASSWORD }).expect(200);
  return response.body.accessToken as string;
}

async function staffToken(role: 'admin' | 'kitchen' = 'kitchen') {
  return qrLogin(await createStaff(role));
}

async function customerToken() {
  const email = uniqueEmail('customer');
  await Customer.create({ name: 'Nimal Perera', email, passwordHash });
  const response = await request(app).post('/api/auth/customer/login').send({ email, password: PASSWORD }).expect(200);
  return response.body.accessToken as string;
}

let tableCounter = 0;
async function createTable(overrides: Record<string, unknown> = {}) {
  tableCounter += 1;
  return DiningTable.create({
    label: `T-${tableCounter}`,
    hall: 'Main hall',
    tableType: 'walk-in',
    capacity: 4,
    qrCodeSlug: `t-${tableCounter}-${randomUUID().slice(0, 8)}`,
    ...overrides,
  });
}

const pair = (accessToken: string, body: Record<string, unknown>) =>
  request(app).post('/api/table-display/pair').set('Authorization', `Bearer ${accessToken}`).send(body);

const deviceMe = (deviceToken: string) =>
  request(app).get('/api/table-display/me').set('Authorization', `Device ${deviceToken}`);

beforeAll(async () => {
  await connectDatabase(withDatabase(config.mongoUri, databaseName));
  await mongoose.connection.dropDatabase();
  await Promise.all([
    User.createIndexes(),
    Customer.createIndexes(),
    RefreshToken.createIndexes(),
    DiningTable.createIndexes(),
  ]);
  passwordHash = await hashPassword(PASSWORD);
});

afterAll(async () => {
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

beforeEach(() => {
  app = createApp(config);
});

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

describe('admin unpairing', () => {
  it('lets an admin unpair a device, after which its token is rejected', async () => {
    const table = await createTable();
    const { body } = await pair(await staffToken(), { tableId: table.id }).expect(201);
    const adminToken = await staffToken('admin');

    const floor = await request(app).get('/api/admin/floors').set('Authorization', `Bearer ${adminToken}`).expect(200);
    const listed = JSON.stringify(floor.body);
    expect(listed).toContain('lastSeenAt');

    const response = await request(app)
      .delete(`/api/admin/tables/${table.id}/device`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(response.body.table.displayDevice).toBeNull();
    await deviceMe(body.deviceToken).expect(401);
  });

  it('is admin-only', async () => {
    const table = await createTable();
    await request(app)
      .delete(`/api/admin/tables/${table.id}/device`)
      .set('Authorization', `Bearer ${await staffToken('kitchen')}`)
      .expect(403);
  });
});

describe('qr staff session', () => {
  it('can be logged out after pairing so no staff session remains on the tablet', async () => {
    const email = await createStaff('kitchen');
    const login = await request(app).post('/api/auth/qr/login').send({ email, password: PASSWORD }).expect(200);
    const cookie = String(login.headers['set-cookie']).split(';', 1)[0];
    expect(cookie.startsWith('tt_refresh_qr=')).toBe(true);

    await request(app).post('/api/auth/logout').set('Cookie', cookie).set('X-Restora-Client', 'qr').expect(204);
    await request(app).post('/api/auth/refresh').set('Cookie', cookie).set('X-Restora-Client', 'qr').expect(401);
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
