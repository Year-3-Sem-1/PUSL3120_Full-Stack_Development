import { once } from 'node:events';
import type { Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { loadConfig } from '../../../src/config/env.js';
import {
  Cart,
  Customer,
  DiningTable,
  RefreshToken,
  RestaurantSettings,
  TableVisit,
  User,
} from '../../../src/model/index.js';
import { createAuthService } from '../../../src/services/auth.js';
import {
  endSession,
  joinSession,
  releaseNoShows,
  showStartCode,
  startDineIn,
} from '../../../src/services/table-sessions.js';
import { startSockets } from '../../../src/sockets/index.js';
import { customerToken, PASSWORD, staffToken, uniqueEmail } from '../../helpers/accounts.js';
import { app, setUpTestApp } from '../../helpers/app.js';
import { latestOtpFor, mailFailures } from '../../helpers/mail.js';
import { createTable, pair } from '../../helpers/tables.js';

setUpTestApp('socket', [User, Customer, RefreshToken, DiningTable, TableVisit, Cart, RestaurantSettings]);

let server: HttpServer;
let sockets: ReturnType<typeof startSockets>;
let opened: Socket[];

beforeAll(async () => {
  const bookingHours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 600, endMinute: 1320 }));
  await RestaurantSettings.create({ name: 'Restora', timezone: 'Asia/Colombo', bookingHours });
});

beforeEach(async () => {
  opened = [];
  server = app.listen(0); // 0 means "any free port"
  sockets = startSockets(server, createAuthService(loadConfig()));
  await once(server, 'listening');
});

afterEach(async () => {
  for (const socket of opened) socket.disconnect();
  await sockets.close();
});

const nextEvent = (socket: Socket, event: string) => new Promise<unknown>((resolve) => socket.once(event, resolve));

function openSocket(auth: { deviceToken?: string; accessToken?: string }) {
  const { port } = server.address() as AddressInfo;
  const socket = io(`http://localhost:${port}`, { path: '/api/socket.io', auth, forceNew: true });
  opened.push(socket);
  return socket;
}

/** Connects and counts the messages that arrive. */
async function listen(auth: Parameters<typeof openSocket>[0]) {
  const socket = openSocket(auth);
  const seen = { messages: 0, sessions: 0 };
  socket.on('table:changed', (...data) => {
    expect(data).toEqual([]);
    seen.messages += 1;
  });
  await nextEvent(socket, 'connect');
  return { socket, seen };
}

/** Pairs a tablet with a new table and connects it. */
async function connectedTablet(overrides = {}) {
  const table = await createTable(overrides);
  const { body } = await pair(await staffToken(), { tableId: table.id }).expect(201);
  return { table, ...(await listen({ deviceToken: body.deviceToken })) };
}

/** Messages arrive in order, so after the goodbye nothing can still be on its way. */
async function hangUp(...connected: { socket: Socket }[]) {
  const goodbyes = connected.map(({ socket }) => nextEvent(socket, 'disconnect'));
  sockets.disconnectSockets();
  await Promise.all(goodbyes);
}

describe('table screen sockets', () => {
  it('tells only the tablet of the table an admin changed', async () => {
    const changed = await connectedTablet();
    const other = await connectedTablet();

    await request(app)
      .post(`/api/admin/tables/${changed.table.id}/walk-in`)
      .set('Authorization', `Bearer ${await staffToken('admin')}`)
      .send({ hostName: 'Nimal', partySize: 2 })
      .expect(201);

    await hangUp(changed, other);
    expect(changed.seen.messages).toBe(1);
    expect(other.seen.messages).toBe(0);
  });

  it('says nothing when the change was refused', async () => {
    const connected = await connectedTablet();

    // Nobody is seated, so there is no session to close.
    await request(app)
      .post(`/api/admin/tables/${connected.table.id}/force-close`)
      .set('Authorization', `Bearer ${await staffToken('admin')}`)
      .expect(404);

    await hangUp(connected);
    expect(connected.seen.messages).toBe(0);
  });

  it('tells the old tablet when another one is paired with its table', async () => {
    const connected = await connectedTablet();
    await pair(await staffToken(), { tableId: connected.table.id }).expect(201);

    await hangUp(connected);
    expect(connected.seen.messages).toBe(1);
  });

  it.each([undefined, 'short', 'A'.repeat(43)])('refuses a connection with the device token %p', async (token) => {
    const error = await nextEvent(openSocket({ deviceToken: token }), 'connect_error');
    expect(error).toMatchObject({ message: 'DEVICE_NOT_PAIRED' });
  });
});

describe('live table sessions', () => {
  const connect = async () => {
    const email = uniqueEmail('guest');
    const { socket, seen } = await listen({ accessToken: await customerToken(email) });
    socket.on('session:changed', (...data) => {
      expect(data).toEqual([]);
      seen.sessions += 1;
    });
    const customer = await Customer.findOne({ email }).orFail().exec();
    return { socket, seen, customer: { id: customer.id as string, name: customer.name } };
  };

  it.each(['the host', 'an admin'])('tells the guests and the tablet when %s ends it', async (who) => {
    const { table, ...tablet } = await connectedTablet();
    const [host, friend, stranger] = [await connect(), await connect(), await connect()];
    const { qrToken } = await DiningTable.findById(table.id).orFail().exec();
    await showStartCode(String(qrToken));
    const { startCode } = await DiningTable.findById(table.id).orFail().exec();
    const start = { qrToken: String(qrToken), customer: host.customer, code: String(startCode), partySize: 2 };
    const { joinPin } = await startDineIn(start);
    await joinSession({ qrToken: String(qrToken), customer: friend.customer, pin: String(joinPin) });

    if (who === 'the host') await endSession({ qrToken: String(qrToken), customerId: host.customer.id });
    else
      await request(app)
        .post(`/api/admin/tables/${table.id}/force-close`)
        .set('Authorization', `Bearer ${await staffToken('admin')}`)
        .expect(200);

    await hangUp(tablet, host, friend, stranger);
    expect(tablet.seen.messages).toBe(3); // The code, the start and the end.
    expect(host.seen.sessions).toBe(2); // The friend joining and the end.
    expect(friend.seen.sessions).toBe(2);
    expect(stranger.seen.sessions).toBe(0);
  });

  it('tells only the people in the session when a friend joins', async () => {
    const qrToken = 's'.repeat(43);
    const table = await createTable({ qrToken });
    const [host, friend, stranger] = [await connect(), await connect(), await connect()];
    await showStartCode(qrToken);
    const { startCode } = await DiningTable.findById(table.id).orFail().exec();
    const { joinPin } = await startDineIn({ qrToken, customer: host.customer, code: String(startCode), partySize: 3 });

    const join = { qrToken, customer: friend.customer, pin: String(joinPin) };
    await joinSession(join);
    await joinSession(join); // Already joined, so nothing changes.

    await hangUp(host, friend, stranger);
    expect(host.seen.sessions).toBe(1);
    expect(friend.seen.sessions).toBe(1);
    expect(stranger.seen.sessions).toBe(0);
  });
});

describe('live tables while booking', () => {
  const day = new Date(Date.now() + 3 * 24 * 60 * 60_000).toISOString().slice(0, 10);
  const booking = (tableId: string) => ({ tableId, partySize: 2, startsAt: `${day}T19:00:00+05:30` });
  const reservable = { tableType: 'reservable' };

  const send = (method: 'post' | 'put' | 'delete', path: string, token: string, body?: object) =>
    request(app)[method](`/api/reservations${path}`).set('Authorization', `Bearer ${token}`).send(body);

  /** Books a table all the way through. This sends two messages: one for the hold and one for the booking. */
  async function book(tableId: string) {
    const email = uniqueEmail('booker');
    const token = await customerToken(email);
    const { body } = await send('post', '', token, booking(tableId)).expect(201);
    const { id } = body.reservation;
    await send('post', `/${id}/confirm`, token, { code: latestOtpFor(email) }).expect(200);
    return { id, token };
  }

  it('tells other customers when a table is held, booked and cancelled', async () => {
    const watcher = await listen({ accessToken: await customerToken() });
    const table = await createTable(reservable);

    const { id, token } = await book(table.id);
    await send('delete', `/${id}`, token).expect(204);
    await send('delete', `/${id}`, token).expect(204); // Already cancelled, so nothing changes.

    await hangUp(watcher);
    expect(watcher.seen.messages).toBe(3);
  });

  it('tells customers when a held table is free again because the email failed', async () => {
    const watcher = await listen({ accessToken: await customerToken() });
    const table = await createTable(reservable);
    mailFailures.required = true;
    await send('post', '', await customerToken(), booking(table.id)).expect(503);

    await hangUp(watcher);
    expect(watcher.seen.messages).toBe(2);
  });

  it('tells the tablets of both tables when a booking moves', async () => {
    const [from, to, other] = [
      await connectedTablet(reservable),
      await connectedTablet(reservable),
      await connectedTablet(reservable),
    ];
    const { id, token } = await book(from.table.id);
    await send('put', `/${id}`, token, booking(to.table.id)).expect(200);

    await hangUp(from, to, other);
    expect(from.seen.messages).toBe(3);
    expect(to.seen.messages).toBe(1);
    expect(other.seen.messages).toBe(0);
  });

  it('tells the tablet when the customer checks in', async () => {
    const connected = await connectedTablet({ ...reservable, qrToken: 'q'.repeat(43) });
    const { id, token } = await book(connected.table.id);
    await TableVisit.updateOne({ _id: id }, { $set: { startsAt: new Date() } }).exec();

    await request(app)
      .post(`/api/qr/${'q'.repeat(43)}/check-in`)
      .set('Authorization', `Bearer ${token}`)
      .send({ password: PASSWORD })
      .expect(200);

    await hangUp(connected);
    expect(connected.seen.messages).toBe(3);
  });

  it('tells the tablet to show the start code, then that the session started', async () => {
    const qrToken = 'd'.repeat(43);
    const connected = await connectedTablet({ qrToken });
    await showStartCode(qrToken);
    await showStartCode(qrToken); // The code is already showing, so nothing changes.
    const { startCode } = await DiningTable.findById(connected.table.id).orFail().exec();

    await request(app)
      .post(`/api/qr/${qrToken}/start`)
      .set('Authorization', `Bearer ${await customerToken()}`)
      .send({ code: startCode, partySize: 1 })
      .expect(201);

    await hangUp(connected);
    expect(connected.seen.messages).toBe(2);
  });

  it('tells the tablet when nobody came', async () => {
    const connected = await connectedTablet(reservable);
    const { id } = await book(connected.table.id);
    const startsAt = new Date(Date.now() - 21 * 60_000);
    await TableVisit.updateOne({ _id: id }, { $set: { startsAt } }).exec();
    // The QR code has been on the tablet since before the booking started.
    await DiningTable.updateOne({ _id: connected.table.id }, { $set: { qrTokenIssuedAt: startsAt } }).exec();
    await releaseNoShows();
    await releaseNoShows(); // Already released, so nothing changes.

    await hangUp(connected);
    expect(connected.seen.messages).toBe(3);
  });

  it('says nothing when a booking is refused', async () => {
    const table = await createTable(reservable);
    await book(table.id);
    const watcher = await listen({ accessToken: await customerToken() });
    await send('post', '', await customerToken(), booking(table.id)).expect(409);

    await hangUp(watcher);
    expect(watcher.seen.messages).toBe(0);
  });

  it('refuses a wrong login and staff accounts', async () => {
    const wrong = await nextEvent(openSocket({ accessToken: 'wrong' }), 'connect_error');
    expect(wrong).toMatchObject({ message: 'AUTHENTICATION_REQUIRED' });
    const staff = await nextEvent(openSocket({ accessToken: await staffToken() }), 'connect_error');
    expect(staff).toMatchObject({ message: 'FORBIDDEN' });
  });
});
