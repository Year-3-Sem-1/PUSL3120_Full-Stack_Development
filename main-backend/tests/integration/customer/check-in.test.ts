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
import { checkIn, releaseNoShows } from '../../../src/services/table-sessions.js';
import { customerToken, PASSWORD, staffToken, uniqueEmail } from '../../helpers/accounts.js';
import { app, setUpTestApp } from '../../helpers/app.js';
import { createTable } from '../../helpers/tables.js';

setUpTestApp('check_in', [User, Customer, RefreshToken, DiningTable, TableVisit, Cart, RestaurantSettings]);

const minutes = (count: number) => count * 60_000;
const newToken = () => randomBytes(32).toString('base64url');

async function createReservableTable(overrides = {}) {
  const qrToken = newToken();
  return { table: await createTable({ tableType: 'reservable', qrToken, ...overrides }), qrToken };
}

async function signIn() {
  const email = uniqueEmail('customer');
  const token = await customerToken(email);
  const customer = await Customer.findOne({ email }).orFail().exec();
  return { id: customer.id as string, name: customer.name, token };
}

const book = (customerId: string, tableId: string, startsAt = new Date(), overrides = {}) =>
  TableVisit.create({
    tableId,
    hostCustomerId: customerId,
    visitType: 'reservation',
    partySize: 2,
    joinPin: '1234',
    status: 'reserved',
    startsAt,
    endsAt: new Date(startsAt.getTime() + minutes(120)),
    ...overrides,
  });

const sendCheckIn = (token: string, qrToken: string, password = PASSWORD) =>
  request(app).post(`/api/qr/${qrToken}/check-in`).set('Authorization', `Bearer ${token}`).send({ password });

const getSession = (token: string, qrToken: string) =>
  request(app).get(`/api/qr/${qrToken}/session`).set('Authorization', `Bearer ${token}`);

const statusOf = async (visitId: string) => (await TableVisit.findById(visitId).orFail().exec()).status;

beforeAll(async () => {
  await RestaurantSettings.create({ name: 'Restora', timezone: 'Asia/Colombo', noShowCancelMinutes: 20 });
});

describe('checking in', () => {
  it('starts the session with an empty cart', async () => {
    const me = await signIn();
    const { table, qrToken } = await createReservableTable();
    const booking = await book(me.id, table.id);

    const { body } = await sendCheckIn(me.token, qrToken).expect(200);

    expect(body).toEqual({
      session: {
        id: booking.id,
        partySize: 2,
        endsAt: booking.endsAt.toISOString(),
        isHost: true,
        canExtend: false,
        joinPin: '1234',
        participants: [{ name: me.name, isHost: true }],
      },
    });
    const seated = await TableVisit.findById(booking.id).orFail().exec();
    expect(seated).toMatchObject({ status: 'seated', checkedInAt: expect.any(Date), endsAt: booking.endsAt });
    expect(String((await DiningTable.findById(table.id).orFail().exec()).activeVisitId)).toBe(booking.id);

    const cart = await Cart.findOne({ visitId: booking._id }).orFail().exec();
    expect(cart).toMatchObject({ status: 'open', currentRound: 1 });
    expect(cart.items).toHaveLength(0);
    expect(cart.participants).toHaveLength(1);
    expect(cart.participants[0]).toMatchObject({ displayName: me.name, isHost: true });

    const scan = await request(app).get(`/api/qr/${qrToken}`).expect(200);
    expect(scan.body.table.state).toBe('occupied');
  });

  it('needs the right password, even on a phone that is logged in', async () => {
    const me = await signIn();
    const { table, qrToken } = await createReservableTable();
    const booking = await book(me.id, table.id);

    const { body } = await sendCheckIn(me.token, qrToken, 'WrongPassword1').expect(403);

    expect(body.error).toBe('INVALID_CREDENTIALS');
    expect(await statusOf(booking.id)).toBe('reserved');
  });

  it('needs a customer login', async () => {
    const { qrToken } = await createReservableTable();
    await request(app).post(`/api/qr/${qrToken}/check-in`).send({ password: PASSWORD }).expect(401);
    await sendCheckIn(await staffToken(), qrToken).expect(403);
    await request(app).get(`/api/qr/${qrToken}/session`).expect(401);
  });

  it('refuses someone else without saying whose booking it is', async () => {
    const [me, stranger] = [await signIn(), await signIn()];
    const { table, qrToken } = await createReservableTable();
    const booking = await book(me.id, table.id);

    const { body } = await sendCheckIn(stranger.token, qrToken).expect(404);

    expect(body).toEqual({ error: 'NO_BOOKING_HERE' });
    expect(await statusOf(booking.id)).toBe('reserved');
  });

  it('refuses the wrong table', async () => {
    const me = await signIn();
    const booked = await createReservableTable();
    const other = await createReservableTable();
    await book(me.id, booked.table.id);

    const { body } = await sendCheckIn(me.token, other.qrToken).expect(404);
    expect(body.error).toBe('NO_BOOKING_HERE');
  });

  it('refuses a cancelled booking and an old QR code', async () => {
    const me = await signIn();
    const { table, qrToken } = await createReservableTable();
    await book(me.id, table.id, new Date(), { status: 'cancelled' });

    expect((await sendCheckIn(me.token, qrToken).expect(404)).body.error).toBe('NO_BOOKING_HERE');
    expect((await sendCheckIn(me.token, newToken()).expect(410)).body.error).toBe('QR_EXPIRED');
  });

  it.each([
    ['15 minutes early', -minutes(15), null],
    ['more than 15 minutes early', -minutes(15) - 1, 'CHECK_IN_TOO_EARLY'],
    ['just under 20 minutes late', minutes(20) - 1, null],
    ['20 minutes late', minutes(20), 'BOOKING_MISSED'],
  ])('%s: %s ms gives %s', async (_name, offset, error) => {
    const me = await signIn();
    const { table, qrToken } = await createReservableTable();
    const startsAt = new Date('2027-03-01T13:30:00Z');
    const booking = await book(me.id, table.id, startsAt);

    const result = checkIn({ qrToken, customer: me }, new Date(startsAt.getTime() + offset));

    if (error) await expect(result).rejects.toMatchObject({ code: error });
    else await expect(result).resolves.toMatchObject({ id: booking.id });
  });

  it('refuses while the guests before are still at the table', async () => {
    const [me, before] = [await signIn(), await signIn()];
    const { table, qrToken } = await createReservableTable();
    const earlier = await book(before.id, table.id, new Date(Date.now() - minutes(135)), { status: 'seated' });
    await DiningTable.updateOne({ _id: table._id }, { $set: { activeVisitId: earlier._id } }).exec();
    const booking = await book(me.id, table.id);

    const { body } = await sendCheckIn(me.token, qrToken).expect(409);

    expect(body.error).toBe('TABLE_OCCUPIED');
    expect(await statusOf(booking.id)).toBe('reserved');
    expect(await Cart.countDocuments({ visitId: booking._id })).toBe(0);
  });

  it('gives the same session when the phone tries again', async () => {
    const me = await signIn();
    const { table, qrToken } = await createReservableTable();
    const booking = await book(me.id, table.id);

    const first = await sendCheckIn(me.token, qrToken).expect(200);
    const second = await sendCheckIn(me.token, qrToken).expect(200);

    expect(second.body).toEqual(first.body);
    expect(await Cart.countDocuments({ visitId: booking._id })).toBe(1);
  });

  it('starts only one session when two requests arrive together', async () => {
    const me = await signIn();
    const { table, qrToken } = await createReservableTable();
    const booking = await book(me.id, table.id);

    const results = await Promise.allSettled([checkIn({ qrToken, customer: me }), checkIn({ qrToken, customer: me })]);

    expect(results.some(({ status }) => status === 'fulfilled')).toBe(true);
    expect(await Cart.countDocuments({ visitId: booking._id })).toBe(1);
  });
});

describe('finding my session', () => {
  it('shows it to the customer who checked in, and nobody else', async () => {
    const [me, stranger] = [await signIn(), await signIn()];
    const { table, qrToken } = await createReservableTable();
    const booking = await book(me.id, table.id);
    expect((await getSession(me.token, qrToken).expect(200)).body).toEqual({ session: null });

    await sendCheckIn(me.token, qrToken).expect(200);

    expect((await getSession(me.token, qrToken).expect(200)).body.session.id).toBe(booking.id);
    expect((await getSession(stranger.token, qrToken).expect(200)).body).toEqual({ session: null });
  });
});

describe('no-shows', () => {
  const noShowCount = async (id: string) => (await Customer.findById(id).orFail().exec()).noShowCount;

  it('releases a booking after 20 minutes and counts it once', async () => {
    const me = await signIn();
    const { table } = await createReservableTable();
    const startsAt = new Date('2027-04-01T13:30:00Z');
    const booking = await book(me.id, table.id, startsAt);

    await releaseNoShows(new Date(startsAt.getTime() + minutes(20) - 1));
    expect(await statusOf(booking.id)).toBe('reserved');

    // Like two servers checking at the same moment.
    const late = new Date(startsAt.getTime() + minutes(20));
    await Promise.all([releaseNoShows(late), releaseNoShows(late)]);
    expect(await statusOf(booking.id)).toBe('no-show');
    expect(await noShowCount(me.id)).toBe(1);
  });

  it('leaves customers who checked in alone', async () => {
    const me = await signIn();
    const { table } = await createReservableTable();
    const startsAt = new Date('2027-04-02T13:30:00Z');
    const booking = await book(me.id, table.id, startsAt, { status: 'seated' });

    await releaseNoShows(new Date(startsAt.getTime() + minutes(60)));

    expect(await statusOf(booking.id)).toBe('seated');
    expect(await noShowCount(me.id)).toBe(0);
  });

  it('leaves bookings that are already over alone', async () => {
    const me = await signIn();
    const { table } = await createReservableTable();
    const startsAt = new Date('2027-04-03T13:30:00Z');
    const booking = await book(me.id, table.id, startsAt);

    await releaseNoShows(booking.endsAt);

    expect(await statusOf(booking.id)).toBe('reserved');
    expect(await noShowCount(me.id)).toBe(0);
  });

  it('tells a late customer that the booking was released', async () => {
    const me = await signIn();
    const { table, qrToken } = await createReservableTable();
    await book(me.id, table.id, new Date(Date.now() - minutes(25)));
    await releaseNoShows();

    const { body } = await sendCheckIn(me.token, qrToken).expect(409);
    expect(body.error).toBe('BOOKING_MISSED');
  });
});
