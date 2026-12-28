import request from 'supertest';
import { Customer, DiningTable, RefreshToken, RestaurantSettings, TableVisit, User } from '../../../src/model/index.js';
import { findFreeTables, holdTable } from '../../../src/services/reservations.js';
import { customerToken, staffToken } from '../../helpers/accounts.js';
import { app, setUpTestApp } from '../../helpers/app.js';
import { createTable } from '../../helpers/tables.js';

setUpTestApp('free_tables', [Customer, User, RefreshToken, DiningTable, TableVisit, RestaurantSettings]);

const nimal = { id: '65f000000000000000000001', name: 'Nimal Perera' };
const kamala = { id: '65f000000000000000000002', name: 'Kamala Silva' };

// Times in Sri Lanka, a few days from now, so the tests work on any date.
const day = new Date(Date.now() + 3 * 24 * 60 * 60_000).toISOString().slice(0, 10);
const at = (time: string) => new Date(`${day}T${time}:00+05:30`);

const createReservableTable = (overrides = {}) => createTable({ tableType: 'reservable', ...overrides });

const hold = (tableId: string, customer = kamala) =>
  holdTable({ tableId, customer, partySize: 2, startsAt: at('15:00'), codeHash: 'a'.repeat(64) });

/** The ids of the tables Nimal can pick. */
async function freeFor({ time = '15:00', partySize = 2, now = new Date() } = {}) {
  const tables = await findFreeTables({ customerId: nimal.id, startsAt: at(time), partySize }, now);
  return tables.map((table) => table.id);
}

beforeAll(async () => {
  // Open every day from 10 AM to 10 PM.
  const bookingHours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 600, endMinute: 1320 }));
  await RestaurantSettings.create({ name: 'Restora', timezone: 'Asia/Colombo', bookingHours });
});

beforeEach(async () => {
  await DiningTable.deleteMany({});
  await TableVisit.deleteMany({});
});

describe('finding free tables', () => {
  it('lists tables with enough seats, smallest first', async () => {
    const six = await createReservableTable({ capacity: 6 });
    const four = await createReservableTable({ capacity: 4 });
    await createReservableTable({ capacity: 2 });

    expect(await freeFor({ partySize: 4 })).toEqual([four.id, six.id]);
  });

  it('leaves out walk-in and inactive tables', async () => {
    await createTable({ tableType: 'walk-in' });
    await createReservableTable({ isActive: false });

    expect(await freeFor()).toEqual([]);
  });

  it('leaves out a taken table until its visit is over and cleaned', async () => {
    const taken = await createReservableTable();
    const other = await createReservableTable();
    await hold(taken.id);

    expect(await freeFor()).toEqual([other.id]);
    expect(await freeFor({ time: '17:00' })).toEqual([other.id]);
    expect(await freeFor({ time: '17:15' })).toEqual([taken.id, other.id]);
  });

  it.each([
    ['reserved', false],
    ['seated', false],
    ['cancelled', true],
    ['closed', true],
    ['no-show', true],
  ])('treats a table with a %s visit as free: %s', async (status, free) => {
    const table = await createReservableTable();
    const { id } = await hold(table.id);
    await TableVisit.updateOne({ _id: id }, { $set: { status, heldUntil: null } }).exec();

    expect(await freeFor()).toEqual(free ? [table.id] : []);
  });

  it('shows a held table again when its 10 minutes run out', async () => {
    const table = await createReservableTable();
    const { heldUntil } = await hold(table.id);

    expect(await freeFor({ now: heldUntil as Date })).toEqual([table.id]);
  });

  it('still shows the table this customer is holding', async () => {
    const table = await createReservableTable();
    await hold(table.id, nimal);

    expect(await freeFor()).toEqual([table.id]);
  });
});

describe('GET /api/reservations/times', () => {
  const getTimes = (token: string) =>
    request(app).get('/api/reservations/times').set('Authorization', `Bearer ${token}`);

  it('lists times that can really be searched', async () => {
    const { body } = await getTimes(await customerToken()).expect(200);

    expect(body.timezone).toBe('Asia/Colombo');
    const { times } = body.days.find(({ date }: { date: string }) => date === day);
    // 10 AM to 8 PM, every 15 minutes.
    expect(times).toHaveLength(41);
    for (const time of [times[0], times[40]]) {
      await expect(findFreeTables({ customerId: nimal.id, startsAt: new Date(time), partySize: 2 })).resolves.toEqual(
        [],
      );
    }
  });

  it('needs a customer login', async () => {
    await request(app).get('/api/reservations/times').expect(401);
    await getTimes(await staffToken()).expect(403);
  });
});

describe('GET /api/reservations/free-tables', () => {
  const getFreeTables = (token: string, query = {}) =>
    request(app)
      .get('/api/reservations/free-tables')
      .set('Authorization', `Bearer ${token}`)
      .query({ startsAt: at('15:00').toISOString(), partySize: 2, ...query });

  it('returns only what a customer needs to choose a table', async () => {
    const { id, label } = await createReservableTable();

    const { body } = await getFreeTables(await customerToken()).expect(200);

    expect(body).toEqual({ tables: [{ id, label, hall: 'Main hall', capacity: 4 }] });
  });

  it.each([
    ['a missing time', { startsAt: undefined }, 'INVALID_INPUT'],
    ['an empty party', { partySize: 0 }, 'INVALID_INPUT'],
    ['a time after closing', { startsAt: at('23:00').toISOString() }, 'OUTSIDE_BOOKING_HOURS'],
  ])('refuses %s', async (_name, query, error) => {
    const { body } = await getFreeTables(await customerToken(), query).expect(400);
    expect(body.error).toBe(error);
  });

  it('needs a customer login', async () => {
    await request(app).get('/api/reservations/free-tables').expect(401);
    await getFreeTables(await staffToken()).expect(403);
  });
});
