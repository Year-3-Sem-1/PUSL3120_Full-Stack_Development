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
import { checkIn, joinSession, showStartCode, startDineIn } from '../../../src/services/table-sessions.js';
import { customerToken, staffToken, uniqueEmail } from '../../helpers/accounts.js';
import { app, setUpTestApp } from '../../helpers/app.js';
import { createTable } from '../../helpers/tables.js';

setUpTestApp('join', [User, Customer, RefreshToken, DiningTable, TableVisit, Cart, RestaurantSettings]);

const newToken = () => randomBytes(32).toString('base64url');

async function signIn() {
  const email = uniqueEmail('customer');
  const token = await customerToken(email);
  const customer = await Customer.findOne({ email }).orFail().exec();
  return { id: customer.id as string, name: customer.name, token };
}

/** A dine-in session that has just started, with only the host in it. */
async function startSession(partySize: number) {
  const qrToken = newToken();
  const table = await createTable({ tableType: 'walk-in', capacity: 6, qrToken });
  const host = await signIn();
  await showStartCode(qrToken);
  const { startCode } = await DiningTable.findById(table.id).orFail().exec();
  const session = await startDineIn({ qrToken, customer: host, code: String(startCode), partySize });
  return { qrToken, host, session, pin: String(session.joinPin) };
}

const join = (token: string, qrToken: string, pin: string) =>
  request(app).post(`/api/qr/${qrToken}/join`).set('Authorization', `Bearer ${token}`).send({ pin });

const getSession = async (token: string, qrToken: string) =>
  (await request(app).get(`/api/qr/${qrToken}/session`).set('Authorization', `Bearer ${token}`).expect(200)).body
    .session;

const wrong = (pin: string) => (pin === '1111' ? '2222' : '1111');

beforeAll(async () => {
  await RestaurantSettings.create({ name: 'Restora', timezone: 'Asia/Colombo', noShowCancelMinutes: 20 });
});

describe('the PIN', () => {
  it('is shown to the host only', async () => {
    const { qrToken, host, pin } = await startSession(3);
    const friend = await signIn();
    expect(pin).toMatch(/^\d{4}$/);
    expect(await getSession(friend.token, qrToken)).toBeNull();

    const { body } = await join(friend.token, qrToken, pin).expect(200);

    expect(body.session).toMatchObject({ isHost: false, joinPin: null });
    expect((await getSession(friend.token, qrToken)).joinPin).toBeNull();
    expect((await getSession(host.token, qrToken)).joinPin).toBe(pin);
    const scan = await request(app).get(`/api/qr/${qrToken}`).expect(200);
    expect(scan.text).not.toContain(pin);
  });

  it('is not given to someone ordering alone', async () => {
    const { session } = await startSession(1);
    expect(session.joinPin).toBeNull();
  });
});

describe('joining a table', () => {
  it('adds the friend to the shared cart', async () => {
    const { qrToken, host, session, pin } = await startSession(3);
    const friend = await signIn();

    const { body } = await join(friend.token, qrToken, pin).expect(200);

    const participants = [
      { name: host.name, isHost: true },
      { name: friend.name, isHost: false },
    ];
    expect(body.session).toMatchObject({ id: session.id, partySize: 3, participants });
    expect((await getSession(host.token, qrToken)).participants).toEqual(participants);
    const cart = await Cart.findOne({ visitId: session.id }).orFail().exec();
    expect(cart.participants.map(({ customerId }) => String(customerId))).toEqual([host.id, friend.id]);
  });

  it('refuses a wrong PIN and stops someone who keeps guessing', async () => {
    const { qrToken, session, pin } = await startSession(2);
    const stranger = await signIn();

    for (let guess = 0; guess < 10; guess += 1) {
      const { body } = await join(stranger.token, qrToken, wrong(pin)).expect(400);
      expect(body.error).toBe('WRONG_PIN');
    }

    await join(stranger.token, qrToken, pin).expect(429);
    expect((await Cart.findOne({ visitId: session.id }).orFail().exec()).participants).toHaveLength(1);
  });

  it('refuses more people than the host chose', async () => {
    const { qrToken, pin } = await startSession(2);
    await join((await signIn()).token, qrToken, pin).expect(200);

    const { body } = await join((await signIn()).token, qrToken, pin).expect(409);
    expect(body.error).toBe('SESSION_FULL');
  });

  it('gives the last place to only one of two friends', async () => {
    const { qrToken, session, pin } = await startSession(2);
    const friends = [await signIn(), await signIn()];

    const results = await Promise.allSettled(friends.map((customer) => joinSession({ qrToken, customer, pin })));

    expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    expect((await Cart.findOne({ visitId: session.id }).orFail().exec()).participants).toHaveLength(2);
  });

  it('counts a friend once, however often they press Join', async () => {
    const { qrToken, session, pin } = await startSession(3);
    const friend = await signIn();

    await Promise.all([1, 2].map(() => joinSession({ qrToken, customer: friend, pin })));
    await join(friend.token, qrToken, pin).expect(200);

    expect((await Cart.findOne({ visitId: session.id }).orFail().exec()).participants).toHaveLength(2);
  });

  it('refuses when someone is ordering alone or nobody is seated', async () => {
    const friend = await signIn();
    const alone = await startSession(1);
    expect((await join(friend.token, alone.qrToken, '1234').expect(409)).body.error).toBe('SESSION_NOT_SHARED');

    const qrToken = newToken();
    await createTable({ qrToken });
    expect((await join(friend.token, qrToken, '1234').expect(409)).body.error).toBe('NO_SESSION_HERE');
    await join(friend.token, newToken(), '1234').expect(410);
  });

  it('needs a customer login and a 4-digit PIN', async () => {
    const { qrToken, pin } = await startSession(2);
    await request(app).post(`/api/qr/${qrToken}/join`).send({ pin }).expect(401);
    await join(await staffToken(), qrToken, pin).expect(403);
    await join((await signIn()).token, qrToken, '12').expect(400);
  });

  it('works for a reservation, up to the number of people booked', async () => {
    const qrToken = newToken();
    const table = await createTable({ tableType: 'reservable', qrToken });
    const host = await signIn();
    const startsAt = new Date();
    await TableVisit.create({
      tableId: table.id,
      hostCustomerId: host.id,
      visitType: 'reservation',
      partySize: 2,
      joinPin: '4821',
      status: 'reserved',
      startsAt,
      endsAt: new Date(startsAt.getTime() + 120 * 60_000),
    });
    expect((await checkIn({ qrToken, customer: host })).joinPin).toBe('4821');

    await join((await signIn()).token, qrToken, '4821').expect(200);
    await join((await signIn()).token, qrToken, '4821').expect(409);
  });
});
