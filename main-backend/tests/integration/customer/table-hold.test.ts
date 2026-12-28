import mongoose from 'mongoose';
import { DiningTable, RestaurantSettings, TableVisit } from '../../../src/model/index.js';
import { holdTable } from '../../../src/services/reservations.js';
import { setUpTestApp } from '../../helpers/app.js';
import { createTable } from '../../helpers/tables.js';

setUpTestApp('table_hold', [DiningTable, TableVisit, RestaurantSettings]);

const minuteMs = 60_000;
const now = new Date();
const minutesFromNow = (minutes: number) => new Date(now.getTime() + minutes * minuteMs);

// Times in Sri Lanka, a few days from now, so the tests work on any date.
const day = minutesFromNow(3 * 24 * 60)
  .toISOString()
  .slice(0, 10);
const at = (time: string) => new Date(`${day}T${time}:00+05:30`);

const newCustomer = (name = 'Nimal Perera') => ({ id: new mongoose.Types.ObjectId().toString(), name });
const createReservableTable = (overrides = {}) => createTable({ tableType: 'reservable', ...overrides });

function hold(tableId: string, overrides: Partial<Parameters<typeof holdTable>[0]> = {}, when = now) {
  const booking = { customer: newCustomer(), partySize: 2, startsAt: at('19:00'), codeHash: 'a'.repeat(64) };
  return holdTable({ tableId, ...booking, ...overrides }, when);
}

beforeAll(async () => {
  // Open every day from 10 AM to 10 PM.
  const bookingHours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 600, endMinute: 1320 }));
  await RestaurantSettings.create({ name: 'Restora', timezone: 'Asia/Colombo', bookingHours });
});

describe('holding a table', () => {
  it('keeps the table for 10 minutes, for a two-hour visit', async () => {
    const table = await createReservableTable();
    const customer = newCustomer();

    const { id } = await hold(table.id, { customer });

    const visit = await TableVisit.findById(id).lean().exec();
    expect(visit).toMatchObject({
      tableId: table._id,
      hostName: 'Nimal Perera',
      visitType: 'reservation',
      status: 'held',
      partySize: 2,
      startsAt: at('19:00'),
      endsAt: at('21:00'),
      heldUntil: minutesFromNow(10),
    });
    expect(visit?.hostCustomerId?.toString()).toBe(customer.id);
  });

  it('refuses a second customer until the first visit is over and cleaned', async () => {
    const table = await createReservableTable();
    await hold(table.id, { startsAt: at('15:00') });

    await expect(hold(table.id, { startsAt: at('17:14') })).rejects.toThrow('TABLE_ALREADY_BOOKED');
    await expect(hold(table.id, { startsAt: at('17:15') })).resolves.toBeTruthy();
  });

  it('lets only one of several people hold the same table at the same moment', async () => {
    const table = await createReservableTable();

    const results = await Promise.allSettled(Array.from({ length: 8 }, () => hold(table.id)));

    const refused = results.filter((result) => result.status === 'rejected');
    expect(refused).toHaveLength(7);
    for (const result of refused) expect(result.reason.message).toBe('TABLE_ALREADY_BOOKED');
    expect(await TableVisit.countDocuments({ tableId: table._id })).toBe(1);
  });

  it('frees the table when the 10 minutes run out', async () => {
    const table = await createReservableTable();
    await hold(table.id);

    await expect(hold(table.id, {}, minutesFromNow(9))).rejects.toThrow('TABLE_ALREADY_BOOKED');
    await expect(hold(table.id, {}, minutesFromNow(10))).resolves.toBeTruthy();
  });

  it('releases the first table when the customer picks another one', async () => {
    const [first, second] = [await createReservableTable(), await createReservableTable()];
    const customer = newCustomer();
    await hold(first.id, { customer });
    await hold(second.id, { customer });

    expect(await TableVisit.countDocuments({ hostCustomerId: customer.id })).toBe(1);
    await expect(hold(first.id)).resolves.toBeTruthy();
  });

  it('gives a customer one table when they pick several at the same moment', async () => {
    const tables = await Promise.all(Array.from({ length: 4 }, () => createReservableTable()));
    const customer = newCustomer();

    await Promise.all(tables.map((table) => hold(table.id, { customer })));

    expect(await TableVisit.countDocuments({ hostCustomerId: customer.id })).toBe(1);
  });

  it('keeps the first hold when the second table is already taken', async () => {
    const [first, second] = [await createReservableTable(), await createReservableTable()];
    const customer = newCustomer();
    await hold(first.id, { customer });
    await hold(second.id);

    await expect(hold(second.id, { customer })).rejects.toThrow('TABLE_ALREADY_BOOKED');
    expect(await TableVisit.countDocuments({ hostCustomerId: customer.id, tableId: first._id })).toBe(1);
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

    if (free) await expect(hold(table.id)).resolves.toBeTruthy();
    else await expect(hold(table.id)).rejects.toThrow('TABLE_ALREADY_BOOKED');
  });
});

describe('refused holds', () => {
  it.each([
    ['a time that has passed', { startsAt: minutesFromNow(-1) }, 'BOOKING_TIME_PASSED'],
    ['a day more than two weeks away', { startsAt: minutesFromNow(15 * 24 * 60) }, 'BOOKING_TOO_FAR_AHEAD'],
    ['a visit that ends after closing', { startsAt: at('20:30') }, 'OUTSIDE_BOOKING_HOURS'],
    ['more people than seats', { partySize: 5 }, 'PARTY_TOO_LARGE'],
  ])('refuses %s', async (_name, overrides, error) => {
    const table = await createReservableTable({ capacity: 4 });
    await expect(hold(table.id, overrides)).rejects.toThrow(error);
  });

  it('refuses walk-in, inactive and unknown tables', async () => {
    const walkIn = await createTable({ tableType: 'walk-in' });
    const inactive = await createReservableTable({ isActive: false });

    for (const id of [walkIn.id, inactive.id, newCustomer().id]) {
      await expect(hold(id)).rejects.toThrow('TABLE_NOT_FOUND');
    }
  });
});
