import { once } from 'node:events';
import type { Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { Customer, DiningTable, RefreshToken, TableVisit, User } from '../../../src/model/index.js';
import { startSockets } from '../../../src/sockets/index.js';
import { staffToken } from '../../helpers/accounts.js';
import { app, setUpTestApp } from '../../helpers/app.js';
import { createTable, pair } from '../../helpers/tables.js';

setUpTestApp('socket', [User, Customer, RefreshToken, DiningTable, TableVisit]);

let server: HttpServer;
let sockets: ReturnType<typeof startSockets>;
let tablets: Socket[];

beforeEach(async () => {
  tablets = [];
  server = app.listen(0); // 0 means "any free port"
  sockets = startSockets(server);
  await once(server, 'listening');
});

afterEach(async () => {
  for (const tablet of tablets) tablet.disconnect();
  await sockets.close();
});

const nextEvent = (tablet: Socket, event: string) => new Promise<unknown>((resolve) => tablet.once(event, resolve));

function openTablet(deviceToken?: string) {
  const { port } = server.address() as AddressInfo;
  const tablet = io(`http://localhost:${port}`, { path: '/api/socket.io', auth: { deviceToken }, forceNew: true });
  tablets.push(tablet);
  return tablet;
}

/** Pairs a tablet with a new table, connects it and counts the messages it gets. */
async function connectedTablet() {
  const table = await createTable();
  const { body } = await pair(await staffToken(), { tableId: table.id }).expect(201);
  const tablet = openTablet(body.deviceToken);
  const seen = { messages: 0 };
  tablet.on('table:changed', () => {
    seen.messages += 1;
  });
  await nextEvent(tablet, 'connect');
  return { table, tablet, seen };
}

/** Messages arrive in order, so after the goodbye nothing can still be on its way. */
async function hangUp(...connected: { tablet: Socket }[]) {
  const goodbyes = connected.map(({ tablet }) => nextEvent(tablet, 'disconnect'));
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
    const error = await nextEvent(openTablet(token), 'connect_error');
    expect(error).toMatchObject({ message: 'DEVICE_NOT_PAIRED' });
  });
});