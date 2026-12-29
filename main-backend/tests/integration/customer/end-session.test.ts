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
import { findFreeTables, holdTable } from '../../../src/services/reservations.js';
import {
  checkIn,
  endSession,
  extendSession,
  getMySession,
  joinSession,
  releaseNoShows,
} from '../../../src/services/table-sessions.js';
import { customerToken, staffToken, uniqueEmail } from '../../helpers/accounts.js';
import { app, setUpTestApp } from '../../helpers/app.js';
import { createTable, deviceMe, pair } from '../../helpers/tables.js';

setUpTestApp('end_session', [User, Customer, RefreshToken, DiningTable, TableVisit, Cart, RestaurantSettings]);

const newToken = () => randomBytes(32).toString('base64url');
// A Friday in Colombo, where the restaurant is open from 11:00 to 22:00.
const at = (time: string) => new Date(`2027-03-05T${time}:00+05:30`);

async function signIn() {
  const email = uniqueEmail('customer');
  const token = await customerToken(email);
  const customer = await Customer.findOne({ email }).orFail().exec();
  return { id: customer.id as string, name: customer.name, token };
}

type Person = Awaited<ReturnType<typeof signIn>>;

const book = (host: Person, tableId: string, from: Date, to: Date, overrides = {}) =>
  TableVisit.create({
    tableId,
    hostCustomerId: host.id,
    hostName: host.name,
    visitType: 'reservation',
    partySize: 2,
    joinPin: '4821',
    status: 'reserved',
    startsAt: from,
    endsAt: to,
    ...overrides,
  });

/** A booking from 17:00 to 19:00 that has checked in. */
async function seatedBooking(startsAt = at('17:00'), endsAt = at('19:00')) {
  const qrToken = newToken();
  const table = await createTable({ tableType: 'reservable', qrToken });
  const host = await signIn();
  const visit = await book(host, table.id, startsAt, endsAt);
  await checkIn({ qrToken, customer: host }, startsAt);
  return { qrToken, table, host, visit, input: { qrToken, customerId: host.id } };
}

const tableNow = async (id: string) => DiningTable.findById(id).orFail().exec();
const post = (token: string, qrToken: string, action: string) =>
  request(app).post(`/api/qr/${qrToken}/${action}`).set('Authorization', `Bearer ${token}`);

beforeAll(async () => {
  const bookingHours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 660, endMinute: 1320 }));
  await RestaurantSettings.create({
    name: 'Restora',
    timezone: 'Asia/Colombo',
    noShowCancelMinutes: 20,
    defaultVisitMinutes: 120,
    bookingHours,
  });
});

describe('ending a session', () => {
  it('closes it, stops the old QR and starts 15 minutes of cleaning', async () => {
    const { qrToken, table, visit, input } = await seatedBooking();

    await endSession(input, at('18:10'));

    expect(await TableVisit.findById(visit.id).orFail().exec()).toMatchObject({
      status: 'closed',
      closedAt: at('18:10'),
    });
    expect((await Cart.findOne({ visitId: visit.id }).orFail().exec()).status).toBe('closed');
    expect(await tableNow(table.id)).toMatchObject({
      activeVisitId: null,
      qrToken: null,
      cleaningUntil: at('18:25'),
    });
    expect((await request(app).get(`/api/qr/${qrToken}`).expect(410)).body.error).toBe('QR_EXPIRED');
  });

  it('shows cleaning on the tablet, and a new QR code afterwards', async () => {
    const { qrToken, table, host } = await seatedBooking(new Date(), new Date(Date.now() + 120 * 60_000));
    const { deviceToken } = (await pair(await staffToken(), { tableId: table.id }).expect(201)).body;

    await post(host.token, qrToken, 'end').expect(204);
    const cleaning = (await deviceMe(deviceToken).expect(200)).body.table;
    expect(cleaning).toMatchObject({ state: 'cleaning', qrToken: null });

    await DiningTable.updateOne({ _id: table.id }, { $set: { cleaningUntil: new Date(Date.now() - 1) } }).exec();
    const ready = (await deviceMe(deviceToken).expect(200)).body.table;
    expect(ready.state).toBe('available');
    expect(ready.qrToken).toMatch(/^[\w-]{43}$/);
    expect(ready.qrToken).not.toBe(qrToken);
  });

  it('can only be done by the host', async () => {
    const { qrToken, visit } = await seatedBooking(new Date(), new Date(Date.now() + 120 * 60_000));
    const [friend, stranger] = [await signIn(), await signIn()];
    await joinSession({ qrToken, customer: friend, pin: '4821' });

    for (const action of ['end', 'extend']) {
      await request(app).post(`/api/qr/${qrToken}/${action}`).expect(401);
      await post(await staffToken(), qrToken, action).expect(403);
      expect((await post(friend.token, qrToken, action).expect(403)).body.error).toBe('HOST_ONLY');
      expect((await post(stranger.token, qrToken, action).expect(403)).body.error).toBe('HOST_ONLY');
    }
    expect((await TableVisit.findById(visit.id).orFail().exec()).status).toBe('seated');
  });

  it('refuses at a table where nobody is seated', async () => {
    const qrToken = newToken();
    await createTable({ qrToken });
    const { token } = await signIn();
    expect((await post(token, qrToken, 'end').expect(409)).body.error).toBe('NO_SESSION_HERE');
  });

  it('starts cleaning only once when End is pressed twice', async () => {
    const { table, input } = await seatedBooking();
    const results = await Promise.allSettled([endSession(input, at('18:10')), endSession(input, at('18:11'))]);
    expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    expect((await tableNow(table.id)).activeVisitId).toBeNull();
  });
});

describe('booking a table after a session', () => {
  const freeAt = async (tableId: string, startsAt: Date, now: Date) => {
    const customer = await signIn();
    const listed = await findFreeTables({ customerId: customer.id, startsAt, partySize: 2 }, now);
    const held = await holdTable({ tableId, customer, partySize: 2, startsAt, codeHash: 'a'.repeat(64) }, now).then(
      () => true,
      (error) => {
        expect(error.code).toBe('TABLE_ALREADY_BOOKED');
        return false;
      },
    );
    expect(listed.some(({ id }) => id === tableId)).toBe(held);
    return held;
  };

  it('is possible sooner after an early finish, but not during cleaning', async () => {
    const { table, input } = await seatedBooking();
    await endSession(input, at('18:10'));

    expect(await freeAt(table.id, at('18:15'), at('18:11'))).toBe(false);
    expect(await freeAt(table.id, at('18:30'), at('18:11'))).toBe(true);
  });

  it('leaves time for cleaning when guests are still there after their time', async () => {
    const { table } = await seatedBooking();
    expect(await freeAt(table.id, at('19:30'), at('19:20'))).toBe(false);
    expect(await freeAt(table.id, at('19:45'), at('19:20'))).toBe(true);
  });
});

describe('when the guests before stay late', () => {
  /** The next booking starts at 19:15, but the table is only ready at 19:40. */
  async function lateStart() {
    const { table, input } = await seatedBooking();
    const next = await signIn();
    const booking = await book(next, table.id, at('19:15'), at('21:15'));
    await releaseNoShows(at('19:36'));
    await endSession(input, at('19:25'));
    await releaseNoShows(at('19:39'));
    const qrToken = newToken();
    await DiningTable.updateOne(
      { _id: table.id },
      { $set: { qrToken, qrTokenIssuedAt: at('19:40'), cleaningUntil: null } },
    ).exec();
    return { next, booking, qrToken };
  }

  it('gives the next customer 20 minutes from when the table is ready', async () => {
    const { next, booking, qrToken } = await lateStart();
    await releaseNoShows(at('19:59'));

    const session = await checkIn({ qrToken, customer: next }, at('19:59'));
    expect(session).toMatchObject({ id: booking.id, endsAt: at('21:15') });
  });

  it('still releases the booking if nobody comes then', async () => {
    const { next, booking } = await lateStart();
    await releaseNoShows(at('20:00'));
    expect((await TableVisit.findById(booking.id).orFail().exec()).status).toBe('no-show');
    expect((await Customer.findById(next.id).orFail().exec()).noShowCount).toBe(1);
  });
});

describe('staying 20 minutes longer', () => {
  it('is offered to the host from 15 minutes before the end', async () => {
    const { qrToken, host, input } = await seatedBooking();
    const friend = await signIn();
    await joinSession({ qrToken, customer: friend, pin: '4821' }, at('17:05'));

    expect((await getMySession(qrToken, host.id, at('18:44')))?.canExtend).toBe(false);
    await expect(extendSession(input, at('18:44'))).rejects.toMatchObject({ code: 'EXTEND_TOO_EARLY' });
    expect((await getMySession(qrToken, host.id, at('18:45')))?.canExtend).toBe(true);
    expect((await getMySession(qrToken, friend.id, at('18:45')))?.canExtend).toBe(false);

    expect(await extendSession(input, at('18:45'))).toMatchObject({ endsAt: at('19:20'), canExtend: false });
  });

  it('counts from now if the time is already over', async () => {
    const { input } = await seatedBooking();
    expect(await extendSession(input, at('19:05'))).toMatchObject({ endsAt: at('19:25') });
  });

  it('adds 20 minutes once when pressed twice', async () => {
    const { visit, input } = await seatedBooking();
    await Promise.allSettled([extendSession(input, at('18:50')), extendSession(input, at('18:50'))]);
    expect((await TableVisit.findById(visit.id).orFail().exec()).endsAt).toEqual(at('19:20'));
  });

  it.each([
    ['19:34', 'BOOKED_NEXT'],
    ['19:35', null],
  ])('with the next booking at %s gives %s', async (nextStart, error) => {
    const { table, input } = await seatedBooking();
    await book(await signIn(), table.id, at(nextStart), at('21:35'));

    const result = extendSession(input, at('18:50'));
    if (error) await expect(result).rejects.toMatchObject({ code: error });
    else await expect(result).resolves.toMatchObject({ endsAt: at('19:20') });
  });

  it('respects a table someone is holding, but not a hold that ran out', async () => {
    const { table, input } = await seatedBooking();
    const held = { status: 'held', heldUntil: at('18:55') };
    await book(await signIn(), table.id, at('19:15'), at('21:15'), held);

    await expect(extendSession(input, at('18:50'))).rejects.toMatchObject({ code: 'BOOKED_NEXT' });
    await expect(extendSession(input, at('18:56'))).resolves.toMatchObject({ endsAt: at('19:20') });
  });

  it('never overlaps with someone taking the next time at the same moment', async () => {
    const race = async () => {
      const [{ table, input }, customer] = await Promise.all([seatedBooking(), signIn()]);
      const next = { tableId: table.id, customer, partySize: 2, startsAt: at('19:15'), codeHash: 'a'.repeat(64) };
      const results = await Promise.allSettled([extendSession(input, at('18:50')), holdTable(next, at('18:50'))]);
      return results.filter(({ status }) => status === 'fulfilled').length;
    };
    expect(await Promise.all(Array.from({ length: 6 }, race))).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it('stops at closing time', async () => {
    const { input } = await seatedBooking(at('19:45'), at('21:45'));
    await expect(extendSession(input, at('21:40'))).rejects.toMatchObject({ code: 'CLOSING_SOON' });
    const earlier = await seatedBooking(at('19:40'), at('21:40'));
    await expect(extendSession(earlier.input, at('21:35'))).resolves.toMatchObject({ endsAt: at('22:00') });
  });

  it('is only for bookings', async () => {
    const { qrToken, visit, host, input } = await seatedBooking();
    await TableVisit.updateOne({ _id: visit.id }, { $set: { visitType: 'walk-in' } }).exec();
    expect((await getMySession(qrToken, host.id, at('18:50')))?.canExtend).toBe(false);
    await expect(extendSession(input, at('18:50'))).rejects.toMatchObject({ code: 'NOTHING_TO_EXTEND' });
  });

  it('keeps the table from being booked for the extra time', async () => {
    const { table, input } = await seatedBooking();
    await extendSession(input, at('18:50'));
    const { id } = await signIn();
    const free = (startsAt: Date) => findFreeTables({ customerId: id, startsAt, partySize: 2 }, at('18:51'));
    expect((await free(at('19:30'))).map((other) => other.id)).not.toContain(table.id);
    expect((await free(at('19:45'))).map((other) => other.id)).toContain(table.id);
  });
});

describe('admin', () => {
  const asAdmin = async (tableId: string, action: string) =>
    request(app)
      .post(`/api/admin/tables/${tableId}/${action}`)
      .set('Authorization', `Bearer ${await staffToken('admin')}`);

  it('starts cleaning when closing a session, and can mark the table ready early', async () => {
    const { table, visit } = await seatedBooking(new Date(), new Date(Date.now() + 120 * 60_000));
    const { deviceToken } = (await pair(await staffToken(), { tableId: table.id }).expect(201)).body;

    const closed = await asAdmin(table.id, 'force-close');
    expect(closed.body.table).toMatchObject({ status: 'cleaning', session: null, cleaningUntil: expect.any(String) });
    expect((await TableVisit.findById(visit.id).orFail().exec()).status).toBe('closed');
    expect((await deviceMe(deviceToken)).body.table).toMatchObject({ state: 'cleaning', qrToken: null });

    const ready = await asAdmin(table.id, 'mark-ready');
    expect(ready.status).toBe(200);
    expect(ready.body.table).toMatchObject({ status: 'free', cleaningUntil: null });
    expect((await deviceMe(deviceToken)).body.table).toMatchObject({
      state: 'available',
      qrToken: expect.any(String),
    });
  });

  it('can seat guests during cleaning, and they get a QR code right away', async () => {
    const table = await createTable({ cleaningUntil: new Date(Date.now() + 600_000) });
    const { deviceToken } = (await pair(await staffToken(), { tableId: table.id }).expect(201)).body;

    await request(app)
      .post(`/api/admin/tables/${table.id}/walk-in`)
      .set('Authorization', `Bearer ${await staffToken('admin')}`)
      .send({ hostName: 'Nimal', partySize: 2 })
      .expect(201);

    expect((await deviceMe(deviceToken)).body.table).toMatchObject({
      state: 'occupied',
      qrToken: expect.any(String),
    });
  });

  it('needs an admin to mark a table ready', async () => {
    const table = await createTable({ cleaningUntil: new Date(Date.now() + 600_000) });
    const { token } = await signIn();
    await request(app)
      .post(`/api/admin/tables/${table.id}/mark-ready`)
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
    expect((await asAdmin('6'.repeat(24), 'mark-ready')).status).toBe(404);
  });
});
