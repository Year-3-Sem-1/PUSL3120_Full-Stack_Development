import { randomBytes } from 'node:crypto';
import request from 'supertest';
import {
  Cart,
  Customer,
  DiningTable,
  RefreshToken,
  RestaurantSettings,
  TableVisit,
  User,
} from '../../../src/model/index.js';
import { showStartCode, startDineIn } from '../../../src/services/table-sessions.js';
import { customerToken, staffToken, uniqueEmail } from '../../helpers/accounts.js';
import { app, setUpTestApp } from '../../helpers/app.js';
import { createTable, deviceMe, pair } from '../../helpers/tables.js';

setUpTestApp('dine_in', [User, Customer, RefreshToken, DiningTable, TableVisit, Cart, RestaurantSettings]);

const newToken = () => randomBytes(32).toString('base64url');

async function createDineInTable(overrides = {}) {
  const qrToken = newToken();
  return { table: await createTable({ tableType: 'walk-in', capacity: 4, qrToken, ...overrides }), qrToken };
}

async function signIn() {
  const email = uniqueEmail('customer');
  const token = await customerToken(email);
  const customer = await Customer.findOne({ email }).orFail().exec();
  return { id: customer.id as string, name: customer.name, token };
}

const requestCode = (token: string, qrToken: string) =>
  request(app).post(`/api/qr/${qrToken}/start-code`).set('Authorization', `Bearer ${token}`);

const start = (token: string, qrToken: string, code: string, partySize = 1) =>
  request(app).post(`/api/qr/${qrToken}/start`).set('Authorization', `Bearer ${token}`).send({ code, partySize });

/** Reads the code like the tablet does, from the database. */
const shownCode = async (tableId: string) => String((await DiningTable.findById(tableId).orFail().exec()).startCode);

const wrong = (code: string) => (code === '1111' ? '2222' : '1111');

beforeAll(async () => {
  await RestaurantSettings.create({ name: 'Restora', timezone: 'Asia/Colombo', defaultVisitMinutes: 120 });
});

describe('the code on the tablet', () => {
  it('is shown on the tablet, but never sent to the phone', async () => {
    const me = await signIn();
    const { table, qrToken } = await createDineInTable();
    const paired = await pair(await staffToken(), { tableId: table.id }).expect(201);
    expect((await deviceMe(paired.body.deviceToken).expect(200)).body.table.startCode).toBeNull();

    const answer = await requestCode(me.token, qrToken).expect(200);

    // toEqual fails on extra fields, so a leaked code would be caught.
    expect(answer.body).toEqual({ expiresInSeconds: 120 });
    const tablet = await deviceMe(paired.body.deviceToken).expect(200);
    expect(tablet.body.table.startCode).toEqual({
      code: expect.stringMatching(/^\d{4}$/),
      expiresAt: expect.any(String),
    });
    const scan = await request(app).get(`/api/qr/${qrToken}`).expect(200);
    expect(scan.text).not.toContain(tablet.body.table.startCode.code);
  });

  it('stays the same until it expires, then a new one is made', async () => {
    const { table, qrToken } = await createDineInTable();
    const now = new Date();
    const later = (seconds: number) => new Date(now.getTime() + seconds * 1000);

    await showStartCode(qrToken, now);
    const first = await DiningTable.findById(table.id).orFail().exec();
    expect(await showStartCode(qrToken, later(90))).toEqual({ expiresInSeconds: 30 });
    expect(await shownCode(table.id)).toBe(first.startCode);

    expect(await showStartCode(qrToken, later(120))).toEqual({ expiresInSeconds: 120 });
    const second = await DiningTable.findById(table.id).orFail().exec();
    expect(second.startCodeExpiresAt).toEqual(later(240));
  });

  it('is refused at reservation tables, tables in use and tables out of service', async () => {
    const me = await signIn();
    const reservable = await createDineInTable({ tableType: 'reservable' });
    const inactive = await createDineInTable({ isActive: false });
    const occupied = await createDineInTable({ activeVisitId: reservable.table._id });

    const errorAt = async (qrToken: string) => (await requestCode(me.token, qrToken).expect(409)).body.error;
    expect(await errorAt(reservable.qrToken)).toBe('TABLE_FOR_RESERVATIONS');
    expect(await errorAt(inactive.qrToken)).toBe('TABLE_NOT_ACTIVE');
    expect(await errorAt(occupied.qrToken)).toBe('SESSION_ALREADY_STARTED');
    await requestCode(me.token, newToken()).expect(410);
  });

  it('needs a customer login', async () => {
    const { qrToken } = await createDineInTable();
    await request(app).post(`/api/qr/${qrToken}/start-code`).expect(401);
    await requestCode(await staffToken(), qrToken).expect(403);
    await request(app).post(`/api/qr/${qrToken}/start`).send({ code: '1234', partySize: 1 }).expect(401);
  });
});

describe('starting a dine-in session', () => {
  it('opens the session with an empty cart', async () => {
    const me = await signIn();
    const { table, qrToken } = await createDineInTable();
    await requestCode(me.token, qrToken).expect(200);

    const { body } = await start(me.token, qrToken, await shownCode(table.id), 3).expect(201);

    expect(body).toEqual({
      session: {
        id: expect.any(String),
        partySize: 3,
        endsAt: expect.any(String),
        isHost: true,
        canExtend: false,
        joinPin: expect.stringMatching(/^\d{4}$/),
        participants: [{ name: me.name, isHost: true }],
      },
    });
    const visit = await TableVisit.findById(body.session.id).orFail().exec();
    expect(visit).toMatchObject({ status: 'seated', visitType: 'walk-in', partySize: 3, hostName: me.name });
    expect(visit.endsAt.getTime() - visit.startsAt.getTime()).toBe(120 * 60_000);

    const after = await DiningTable.findById(table.id).orFail().exec();
    expect(String(after.activeVisitId)).toBe(visit.id);
    expect(after).toMatchObject({ qrToken, startCode: null, startCodeExpiresAt: null });

    const cart = await Cart.findOne({ visitId: visit._id }).orFail().exec();
    expect(cart).toMatchObject({ status: 'open', currentRound: 1 });
    expect(cart.items).toHaveLength(0);
    expect(cart.participants).toHaveLength(1);
    expect(cart.participants[0]).toMatchObject({ displayName: me.name, isHost: true });
  });

  it('refuses a wrong code', async () => {
    const me = await signIn();
    const { table, qrToken } = await createDineInTable();
    await requestCode(me.token, qrToken).expect(200);

    const { body } = await start(me.token, qrToken, wrong(await shownCode(table.id))).expect(400);

    expect(body.error).toBe('WRONG_START_CODE');
    expect(await TableVisit.countDocuments({ tableId: table._id })).toBe(0);
  });

  it('refuses when no code was shown or its time ran out', async () => {
    const me = await signIn();
    const { table, qrToken } = await createDineInTable();
    expect((await start(me.token, qrToken, '1234').expect(410)).body.error).toBe('START_CODE_EXPIRED');

    const now = new Date();
    await showStartCode(qrToken, now);
    const code = await shownCode(table.id);
    const late = new Date(now.getTime() + 120_000);
    await expect(startDineIn({ qrToken, customer: me, code, partySize: 1 }, late)).rejects.toMatchObject({
      code: 'START_CODE_EXPIRED',
    });
  });

  it('stops someone who keeps guessing', async () => {
    const me = await signIn();
    const { table, qrToken } = await createDineInTable();
    await requestCode(me.token, qrToken).expect(200);
    const code = await shownCode(table.id);

    for (let guess = 0; guess < 10; guess += 1) await start(me.token, qrToken, wrong(code)).expect(400);

    await start(me.token, qrToken, code).expect(429);
  });

  it('refuses more people than the table has seats', async () => {
    const me = await signIn();
    const { table, qrToken } = await createDineInTable({ capacity: 2 });
    await requestCode(me.token, qrToken).expect(200);
    const code = await shownCode(table.id);

    expect((await start(me.token, qrToken, code, 3).expect(400)).body.error).toBe('PARTY_TOO_LARGE');
    await start(me.token, qrToken, code, 0).expect(400);
    await start(me.token, qrToken, code, 2).expect(201);
  });

  it('starts only one session when two people press Start together', async () => {
    const [me, friend] = [await signIn(), await signIn()];
    const { table, qrToken } = await createDineInTable();
    await showStartCode(qrToken);
    const code = await shownCode(table.id);

    const results = await Promise.allSettled(
      [me, friend].map((customer) => startDineIn({ qrToken, customer, code, partySize: 2 })),
    );

    expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    const failed = results.find((result) => result.status === 'rejected');
    expect(failed?.reason).toMatchObject({ code: 'SESSION_ALREADY_STARTED' });
    expect(await TableVisit.countDocuments({ tableId: table._id })).toBe(1);
    expect(await Cart.countDocuments({ tableId: table._id })).toBe(1);
  });

  it('gives the same session when the phone tries again', async () => {
    const me = await signIn();
    const { table, qrToken } = await createDineInTable();
    await requestCode(me.token, qrToken).expect(200);
    const code = await shownCode(table.id);

    const first = await start(me.token, qrToken, code).expect(201);
    const second = await start(me.token, qrToken, code).expect(201);

    expect(second.body).toEqual(first.body);
    expect(await TableVisit.countDocuments({ tableId: table._id })).toBe(1);
  });
});
