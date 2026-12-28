import request from 'supertest';
import { Customer, DiningTable, RefreshToken, RestaurantSettings, TableVisit, User } from '../../../src/model/index.js';
import { changeReservation, findFreeTables, listMyReservations } from '../../../src/services/reservations.js';
import { customerToken, staffToken, uniqueEmail } from '../../helpers/accounts.js';
import { app, setUpTestApp } from '../../helpers/app.js';
import { createTable } from '../../helpers/tables.js';

setUpTestApp('my_reservations', [Customer, User, RefreshToken, DiningTable, TableVisit, RestaurantSettings]);

// Times in Sri Lanka, a few days from now, so the tests work on any date.
const day = new Date(Date.now() + 3 * 24 * 60 * 60_000).toISOString().slice(0, 10);
const at = (time: string) => new Date(`${day}T${time}:00+05:30`);

const createReservableTable = (overrides = {}) => createTable({ tableType: 'reservable', ...overrides });

async function signIn() {
  const email = uniqueEmail('customer');
  const token = await customerToken(email);
  const customer = await Customer.findOne({ email }).orFail().exec();
  return { id: customer.id as string, token };
}

/** Saves a two-hour booking, as if its code was already entered. */
const book = (customerId: string, tableId: string, time = '15:00', overrides = {}) =>
  TableVisit.create({
    tableId,
    hostCustomerId: customerId,
    visitType: 'reservation',
    partySize: 2,
    joinPin: '1234',
    status: 'reserved',
    startsAt: at(time),
    endsAt: new Date(at(time).getTime() + 120 * 60_000),
    ...overrides,
  });

const getMine = (token: string) => request(app).get('/api/reservations').set('Authorization', `Bearer ${token}`);

const change = (token: string, id: string, tableId: string, time: string, partySize = 2) =>
  request(app)
    .put(`/api/reservations/${id}`)
    .set('Authorization', `Bearer ${token}`)
    .send({ tableId, partySize, startsAt: at(time) });

const cancel = (token: string, id: string) =>
  request(app).delete(`/api/reservations/${id}`).set('Authorization', `Bearer ${token}`);

beforeAll(async () => {
  // Open every day from 10 AM to 10 PM.
  const bookingHours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 600, endMinute: 1320 }));
  await RestaurantSettings.create({ name: 'Restora', timezone: 'Asia/Colombo', bookingHours });
});

describe('viewing bookings', () => {
  it("lists only the customer's own bookings, soonest first", async () => {
    const [me, other] = [await signIn(), await signIn()];
    const table = await createReservableTable();
    const later = await book(me.id, table.id, '19:00');
    const sooner = await book(me.id, table.id, '10:00');
    await book(me.id, table.id, '13:00', { status: 'cancelled' });
    await book(other.id, table.id, '15:00');

    const { body } = await getMine(me.token).expect(200);

    expect(body.timezone).toBe('Asia/Colombo');
    // toEqual fails on extra fields, so a leaked PIN would be caught.
    expect(body.reservations[0]).toEqual({
      id: sooner.id,
      startsAt: at('10:00').toISOString(),
      endsAt: at('12:00').toISOString(),
      partySize: 2,
      table: { id: table.id, label: table.label, hall: 'Main hall', capacity: 4 },
      canChange: true,
    });
    expect(body.reservations.map(({ id }: { id: string }) => id)).toEqual([sooner.id, later.id]);
  });

  it('keeps a booking on the list until it ends, but it cannot be changed once it starts', async () => {
    const me = await signIn();
    await book(me.id, (await createReservableTable()).id);
    const mineAt = async (time: string) => (await listMyReservations(me.id, at(time))).reservations;

    expect(await mineAt('14:59')).toMatchObject([{ canChange: true }]);
    expect(await mineAt('15:00')).toMatchObject([{ canChange: false }]);
    expect(await mineAt('17:00')).toEqual([]);
  });

  it('needs a customer login', async () => {
    await request(app).get('/api/reservations').expect(401);
    await getMine(await staffToken()).expect(403);
  });
});

describe('changing a booking', () => {
  it('moves the booking and frees the old table', async () => {
    const [me, other] = [await signIn(), await signIn()];
    const oldTable = await createReservableTable();
    const newTable = await createReservableTable({ capacity: 6 });
    const { id } = await book(me.id, oldTable.id);

    await change(me.token, id, newTable.id, '18:00', 5).expect(200);

    const visit = await TableVisit.findById(id).lean().exec();
    expect(visit).toMatchObject({ status: 'reserved', partySize: 5, startsAt: at('18:00'), endsAt: at('20:00') });
    expect(String(visit?.tableId)).toBe(newTable.id);
    const free = await findFreeTables({ customerId: other.id, startsAt: at('15:00'), partySize: 2 });
    expect(free.map((table) => table.id)).toContain(oldTable.id);
  });

  it('can move a booking by half an hour on the same table', async () => {
    const [me, other] = [await signIn(), await signIn()];
    const table = await createReservableTable();
    const { id } = await book(me.id, table.id);
    const freeFor = async (customerId: string) => {
      const tables = await findFreeTables({ customerId, startsAt: at('15:30'), partySize: 2, changingId: id });
      return tables.map((free) => free.id);
    };

    expect(await freeFor(me.id)).toContain(table.id);
    expect(await freeFor(other.id)).not.toContain(table.id);
    await change(me.token, id, table.id, '15:30').expect(200);
  });

  it('keeps the old booking if the new time is taken', async () => {
    const [me, other] = [await signIn(), await signIn()];
    const table = await createReservableTable();
    const { id } = await book(me.id, table.id, '10:00');
    await book(other.id, table.id, '18:00');

    const { body } = await change(me.token, id, table.id, '17:00').expect(409);

    expect(body.error).toBe('TABLE_ALREADY_BOOKED');
    expect(await TableVisit.findById(id).lean().exec()).toMatchObject({ status: 'reserved', startsAt: at('10:00') });
  });

  it('gives the table to only one of several customers who change at the same moment', async () => {
    const wanted = await createReservableTable();
    const customers = await Promise.all([signIn(), signIn(), signIn()]);
    const bookings = await Promise.all(
      customers.map(async (customer) => book(customer.id, (await createReservableTable()).id)),
    );

    const responses = await Promise.all(
      customers.map((customer, index) => change(customer.token, bookings[index].id, wanted.id, '15:00')),
    );

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409, 409]);
  });

  it('follows the same rules as a new booking', async () => {
    const me = await signIn();
    const table = await createReservableTable({ capacity: 4 });
    const { id } = await book(me.id, table.id);

    expect((await change(me.token, id, table.id, '21:00').expect(400)).body.error).toBe('OUTSIDE_BOOKING_HOURS');
    expect((await change(me.token, id, table.id, '15:00', 5).expect(400)).body.error).toBe('PARTY_TOO_LARGE');
  });

  it("refuses someone else's booking and one that has started", async () => {
    const [me, other] = [await signIn(), await signIn()];
    const table = await createReservableTable();
    const { id } = await book(me.id, table.id);

    expect((await change(other.token, id, table.id, '19:00').expect(409)).body.error).toBe('BOOKING_NOT_CHANGEABLE');
    const late = { visitId: id, customerId: me.id, tableId: table.id, partySize: 2, startsAt: at('19:00') };
    await expect(changeReservation(late, at('15:00'))).rejects.toMatchObject({ code: 'BOOKING_NOT_CHANGEABLE' });
  });
});

describe('cancelling a booking', () => {
  it('frees the table, and cancelling again is fine', async () => {
    const me = await signIn();
    const table = await createReservableTable();
    const { id } = await book(me.id, table.id);

    await cancel(me.token, id).expect(204);
    await cancel(me.token, id).expect(204);

    expect((await TableVisit.findById(id).exec())?.status).toBe('cancelled');
    expect((await getMine(me.token)).body.reservations).toEqual([]);
    const free = await findFreeTables({ customerId: me.id, startsAt: at('15:00'), partySize: 2 });
    expect(free.map((other) => other.id)).toContain(table.id);
  });

  it("refuses someone else's booking and one that has started", async () => {
    const [me, other] = [await signIn(), await signIn()];
    const table = await createReservableTable();
    const { id } = await book(me.id, table.id);
    const started = await book(me.id, table.id, '10:00', { startsAt: new Date(Date.now() - 60_000) });

    await cancel(other.token, id).expect(409);
    await cancel(me.token, started.id).expect(409);
    expect((await TableVisit.findById(id).exec())?.status).toBe('reserved');
  });
});
