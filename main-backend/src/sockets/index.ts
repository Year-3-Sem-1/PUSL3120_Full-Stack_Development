import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type { AuthService } from '../services/auth.js';
import { findTableByDeviceToken } from '../services/table-display.js';
import { HttpError } from '../utils/http-error.js';

// Sockets are only a doorbell: they say "something changed" and the app then
// fetches the new data through the normal API. No data is sent through them.
interface ServerEvents {
  'table:changed': () => void;
  'session:changed': () => void;
}

type SocketServer = Server<Record<string, never>, ServerEvents, Record<string, never>, { rooms: string[] }>;

let io: SocketServer | null = null;

const tableRoom = (tableId: string) => `table:${tableId}`;
const customerRoom = (customerId: string) => `customer:${customerId}`;
const bookingRoom = 'booking';

/** Customers hear about every table and their own session. A tablet hears only about its own table. */
async function findRooms(auth: AuthService, credentials: Record<string, unknown>) {
  if (typeof credentials.accessToken === 'string') {
    const user = await auth.authenticate(credentials.accessToken);
    if (user.role !== 'customer') throw new HttpError(403, 'FORBIDDEN');
    return [bookingRoom, customerRoom(user.id)];
  }
  const found = await findTableByDeviceToken(credentials.deviceToken);
  if (!found) throw new HttpError(401, 'DEVICE_NOT_PAIRED');
  return [tableRoom(found.table.id)];
}

/** Adds web sockets to the HTTP server. Under /api so the existing proxies pass them on. */
export function startSockets(server: HttpServer, auth: AuthService) {
  const sockets: SocketServer = new Server(server, { path: '/api/socket.io', serveClient: false });

  // Runs once for every new connection, before it is accepted.
  sockets.use(async (socket, next) => {
    try {
      socket.data.rooms = await findRooms(auth, socket.handshake.auth);
      next();
    } catch (error) {
      next(new Error(error instanceof HttpError ? error.code : 'INTERNAL_ERROR'));
    }
  });

  sockets.on('connection', (socket) => {
    void socket.join(socket.data.rooms);
  });

  io = sockets;
  return sockets;
}

/** Tells the table's tablet, and customers choosing a table, to fetch again. Does nothing if sockets are not running. */
export function notifyTableChanged(tableId: string) {
  io?.to([tableRoom(tableId), bookingRoom]).emit('table:changed');
}

/** Tells everyone in a table session to fetch it again, for example when a friend joins or the host ends it. */
export function notifySessionChanged(participants: { customerId?: unknown }[]) {
  const rooms = participants.flatMap(({ customerId }) => (customerId ? [customerRoom(String(customerId))] : []));
  // Without rooms, socket.io would send this to everyone.
  if (rooms.length === 0) return;
  io?.to(rooms).emit('session:changed');
}
