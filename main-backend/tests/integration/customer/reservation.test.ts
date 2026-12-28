import mongoose from 'mongoose';
import request from 'supertest';
import { Customer, DiningTable, RefreshToken, RestaurantSettings, TableVisit, User } from '../../../src/model/index.js';
import { deleteAdminTable } from '../../../src/services/floors.js';
import { holdTable } from '../../../src/services/reservations.js';
import { customerToken, staffToken, uniqueEmail } from '../../helpers/accounts.js';
import { app, setUpTestApp } from '../../helpers/app.js';
import { latestOtpFor, mailFailures, sentEmails } from '../../helpers/mail.js';
import { createTable } from '../../helpers/tables.js';

setUpTestApp('reservation', [Customer, User, RefreshToken, DiningTable, TableVisit, RestaurantSettings]);

// 7 PM in Sri Lanka, a few days from now, so the tests work on any date.
const day = new Date(Date.now() + 3 * 24 * 60 * 60_000).toISOString().slice(0, 10);
const startsAt = `${day}T19:00:00+05:30`;

const createReservableTable = () => createTable({ tableType: 'reservable' });

async function signIn() {
  const email = uniqueEmail('customer');
  return { email, token: await customerToken(email) };
}

const start = (token: string, tableId: string, overrides = {}) =>
  request(app)
    .post('/api/reservations')
    .set('Authorization', `Bearer ${token}`)
    .send({ tableId, partySize: 2, startsAt, ...overrides });

const confirm = (token: string, id: string, code: string) =>
  request(app).post(`/api/reservations/${id}/confirm`).set('Authorization', `Bearer ${token}`).send({ code });

const resend = (token: string, id: string) =>
  request(app).post(`/api/reservations/${id}/resend-code`).set('Authorization', `Bearer ${token}`);

/** Pretends the last code was sent over a minute ago, so a new one is allowed. */
const passOneMinute = (id: string) =>
  TableVisit.updateOne({ _id: id }, { $set: { codeSentAt: new Date(Date.now() - 61_000) } }).exec();

/** Signs a new customer in and holds a table, ready to enter the code. */
async function startedReservation() {
  const customer = await signIn();
  const table = await createReservableTable();
  const { body } = await start(customer.token, table.id).expect(201);
  const code = latestOtpFor(customer.email);
  const wrongCode = code === '000000' ? '111111' : '000000';
  return { ...customer, table, id: body.reservation.id as string, code, wrongCode };
}

beforeAll(async () => {
  // Open every day from 10 AM to 10 PM.
  const bookingHours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 600, endMinute: 1320 }));
  await RestaurantSettings.create({ name: 'Restora', timezone: 'Asia/Colombo', bookingHours });
});

describe('starting a reservation', () => {
  it('holds the table and emails a code, without returning it', async () => {
    const { email, token } = await signIn();
    const table = await createReservableTable();

    const { body } = await start(token, table.id).expect(201);

    // toEqual fails on extra fields, so a leaked code or PIN would be caught.
    expect(body).toEqual({
      reservation: {
        id: expect.any(String),
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(`${day}T21:00:00+05:30`).toISOString(),
        heldUntil: expect.any(String),
      },
    });
    const mail = sentEmails.find(({ message }) => message.to === email);
    expect(mail?.message.text).toMatch(/2 guests on .* at 7:00\sPM/);
    expect(mail?.message.text).toMatch(/\b\d{6}\b/);
    expect((await TableVisit.findById(body.reservation.id).exec())?.status).toBe('held');
  });

  it('frees the table again if the email cannot be sent', async () => {
    const { token } = await signIn();
    const table = await createReservableTable();
    mailFailures.required = true;

    const { body } = await start(token, table.id).expect(503);

    expect(body.error).toBe('EMAIL_DELIVERY_FAILED');
    expect(await TableVisit.countDocuments({ tableId: table._id })).toBe(0);
  });

  it('needs a customer login', async () => {
    const table = await createReservableTable();
    await request(app).post('/api/reservations').send({ tableId: table.id, partySize: 2, startsAt }).expect(401);
    await start(await staffToken(), table.id).expect(403);
  });

  it.each([
    ['a time that is not on the quarter hour', { startsAt: `${day}T19:07:00+05:30` }],
    ['a time without a time zone', { startsAt: `${day}T19:00:00` }],
    ['an empty party', { partySize: 0 }],
  ])('refuses %s', async (_name, overrides) => {
    const { token } = await signIn();
    const { body } = await start(token, (await createReservableTable()).id, overrides).expect(400);
    expect(body.error).toBe('INVALID_INPUT');
  });

  it('stops a customer who starts too many bookings', async () => {
    const { token } = await signIn();
    const table = await createReservableTable();

    for (let count = 0; count < 10; count += 1) await start(token, table.id).expect(201);
    await start(token, table.id).expect(429);

    // The limit is for that customer only.
    const other = await signIn();
    await start(other.token, (await createReservableTable()).id).expect(201);
  });
});

describe('sending a new code', () => {
  it('replaces the old code, without holding the table for longer', async () => {
    const { email, token, id, code: oldCode } = await startedReservation();
    const before = await TableVisit.findById(id).exec();
    await passOneMinute(id);

    await resend(token, id).expect(202);

    const newCode = latestOtpFor(email);
    expect(newCode).not.toBe(oldCode);
    expect((await TableVisit.findById(id).exec())?.heldUntil).toEqual(before?.heldUntil);
    await confirm(token, id, oldCode).expect(400);
    await confirm(token, id, newCode).expect(200);
  });

  it('gives 5 new tries after too many wrong codes', async () => {
    const { email, token, id, wrongCode } = await startedReservation();
    for (let count = 0; count < 5; count += 1) await confirm(token, id, wrongCode).expect(400);
    await confirm(token, id, wrongCode).expect(429);
    await passOneMinute(id);

    await resend(token, id).expect(202);

    await confirm(token, id, latestOtpFor(email)).expect(200);
  });

  it('makes the customer wait a minute between codes', async () => {
    const { token, id, code } = await startedReservation();

    const { body } = await resend(token, id).expect(429);

    expect(body.error).toBe('OTP_RESEND_TOO_SOON');
    expect(sentEmails).toHaveLength(1);
    await confirm(token, id, code).expect(200);
  });

  it('sends one email when the button is pressed several times at once', async () => {
    const { token, id } = await startedReservation();
    await passOneMinute(id);

    const responses = await Promise.all(Array.from({ length: 5 }, () => resend(token, id)));

    expect(responses.filter(({ status }) => status === 202)).toHaveLength(1);
    expect(responses.filter(({ status }) => status === 429)).toHaveLength(4);
    expect(sentEmails).toHaveLength(2);
  });

  it('keeps the old code, and allows another try, if the email cannot be sent', async () => {
    const { token, id, code } = await startedReservation();
    await passOneMinute(id);

    mailFailures.required = true;
    await resend(token, id).expect(503);
    await resend(token, id).expect(503);

    await confirm(token, id, code).expect(200);
  });

  it.each([
    [3.5, 'within 3 minutes to confirm'],
    [0.5, 'within 1 minute to confirm'],
  ])('with %s minutes left, the email says "%s"', async (minutesLeft, expected) => {
    const { email, token, id } = await startedReservation();
    await passOneMinute(id);
    const heldUntil = new Date(Date.now() + minutesLeft * 60_000);
    await TableVisit.updateOne({ _id: id }, { $set: { heldUntil } }).exec();

    await resend(token, id).expect(202);

    const mail = sentEmails.filter(({ message }) => message.to === email).at(-1);
    expect(mail?.message.text).toContain(expected);
  });

  it('refuses an expired hold and a hold of someone else', async () => {
    const { token, id } = await startedReservation();
    const other = await signIn();
    await passOneMinute(id);

    await resend(other.token, id).expect(410);
    await TableVisit.updateOne({ _id: id }, { $set: { heldUntil: new Date(Date.now() - 1) } }).exec();
    await resend(token, id).expect(410);
  });
});

describe('confirming with the code', () => {
  it('turns the hold into a booking', async () => {
    const { token, id, code } = await startedReservation();

    const { body } = await confirm(token, id, code).expect(200);

    expect(body.reservation).toMatchObject({ id, partySize: 2 });
    const visit = await TableVisit.findById(id).select('+codeHash').lean().exec();
    // heldUntil must be empty, or MongoDB would treat the booking as an old hold.
    expect(visit).toMatchObject({ status: 'reserved', heldUntil: null, codeHash: null });
  });

  it('gives the same answer when the customer has to send the code again', async () => {
    const { token, id, code } = await startedReservation();
    const first = await confirm(token, id, code).expect(200);
    const second = await confirm(token, id, code).expect(200);
    expect(second.body).toEqual(first.body);

    const other = await signIn();
    await confirm(other.token, id, code).expect(410);
  });

  it('allows another try after a wrong code', async () => {
    const { token, id, code, wrongCode } = await startedReservation();

    const { body } = await confirm(token, id, wrongCode).expect(400);
    expect(body.error).toBe('INVALID_OTP');

    await confirm(token, id, code).expect(200);
  });

  it('allows only 5 tries, even when they are sent at the same moment', async () => {
    const { token, id, code, wrongCode } = await startedReservation();

    const responses = await Promise.all(Array.from({ length: 12 }, () => confirm(token, id, wrongCode)));
    expect(responses.filter(({ status }) => status === 400)).toHaveLength(5);
    expect(responses.filter(({ status }) => status === 429)).toHaveLength(7);

    const { body } = await confirm(token, id, code).expect(429);
    expect(body.error).toBe('OTP_ATTEMPTS_EXCEEDED');
  });

  it('refuses the right code once the 10 minutes are over', async () => {
    const { token, id, code } = await startedReservation();
    await TableVisit.updateOne({ _id: id }, { $set: { heldUntil: new Date(Date.now() - 1) } }).exec();

    const { body } = await confirm(token, id, code).expect(410);
    expect(body.error).toBe('HOLD_EXPIRED');
  });

  it("does not let someone else confirm a customer's booking", async () => {
    const { id, code } = await startedReservation();
    const other = await signIn();
    await confirm(other.token, id, code).expect(410);
  });

  it('refuses the old code after the customer switched tables', async () => {
    const { token, id, code } = await startedReservation();
    await start(token, (await createReservableTable()).id).expect(201);
    await confirm(token, id, code).expect(410);
  });

  it('never gives two people the table when the hold runs out as the code arrives', async () => {
    for (let round = 0; round < 5; round += 1) {
      const { token, id, code, table } = await startedReservation();
      const inTenMinutes = new Date(Date.now() + 10 * 60_000);
      const newCustomer = { id: new mongoose.Types.ObjectId().toString(), name: 'Kamal' };
      const booking = { tableId: table.id, partySize: 2, startsAt: new Date(startsAt), codeHash: 'a'.repeat(64) };

      await Promise.allSettled([
        confirm(token, id, code),
        holdTable({ ...booking, customer: newCustomer }, inTenMinutes),
      ]);

      expect(await TableVisit.countDocuments({ tableId: table._id })).toBe(1);
    }
  });

  it('cannot confirm a table that an admin deleted', async () => {
    const { token, id, code, table } = await startedReservation();
    await deleteAdminTable(table.id);
    await confirm(token, id, code).expect(410);
  });
});
