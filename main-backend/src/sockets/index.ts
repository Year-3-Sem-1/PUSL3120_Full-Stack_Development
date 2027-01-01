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
  'cart:updated': () => void;
  'checkout:updated': () => void;
}

type SocketData = { rooms: string[]; customerId?: string };
type SocketServer = Server<Record<string, never>, ServerEvents, Record<string, never>, SocketData>;
type DisconnectListener = (customerId: string) => void | Promise<void>;

let io: SocketServer | null = null;
const connectedCustomerCounts = new Map<string, number>();
const disconnectListeners = new Set<DisconnectListener>();

const tableRoom = (tableId: string) => `table:${tableId}`;
const customerRoom = (customerId: string) => `customer:${customerId}`;
const bookingRoom = 'booking';

/** Registers a callback that runs when a customer has no remaining open sockets. */
export function onCustomerDisconnected(listener: DisconnectListener) {
  disconnectListeners.add(listener);
  return () => {
    disconnectListeners.delete(listener);
  };
}

/** Customers hear about every table and their own session. A tablet hears only about its own table. */
async function findRooms(auth: AuthService, credentials: Record<string, unknown>): Promise<SocketData> {
  if (typeof credentials.accessToken === 'string') {
    const user = await auth.authenticate(credentials.accessToken);
    if (user.role !== 'customer') throw new HttpError(403, 'FORBIDDEN');
    return { rooms: [bookingRoom, customerRoom(user.id)], customerId: user.id };
  }
  const found = await findTableByDeviceToken(credentials.deviceToken);
  if (!found) throw new HttpError(401, 'DEVICE_NOT_PAIRED');
  return { rooms: [tableRoom(found.table.id)] };
}

/** Adds web sockets to the HTTP server. Under /api so the existing proxies pass them on. */
export function startSockets(server: HttpServer, auth: AuthService) {
  const sockets: SocketServer = new Server(server, { path: '/api/socket.io', serveClient: false });

  // Runs once for every new connection, before it is accepted.
  sockets.use(async (socket, next) => {
    try {
      const data = await findRooms(auth, socket.handshake.auth);
      socket.data.rooms = data.rooms;
      socket.data.customerId = data.customerId;
      next();
    } catch (error) {
      next(new Error(error instanceof HttpError ? error.code : 'INTERNAL_ERROR'));
    }
  });

  sockets.on('connection', (socket) => {
    void socket.join(socket.data.rooms);
    const customerId = socket.data.customerId;
    if (customerId) {
      connectedCustomerCounts.set(customerId, (connectedCustomerCounts.get(customerId) ?? 0) + 1);
      socket.on('disconnect', () => {
        const remaining = (connectedCustomerCounts.get(customerId) ?? 1) - 1;
        if (remaining > 0) {
          connectedCustomerCounts.set(customerId, remaining);
          return;
        }
        connectedCustomerCounts.delete(customerId);
        for (const listener of disconnectListeners) {
          void Promise.resolve(listener(customerId)).catch(() => {});
        }
      });
    }
  });

  io = sockets;
  return sockets;
}

/** Tells the table's tablet, and customers choosing a table, to fetch again. Does nothing if sockets are not running. */
export function notifyTableChanged(tableId: string) {
  io?.to([tableRoom(tableId), bookingRoom]).emit('table:changed');
}

function participantRooms(participants: { customerId?: unknown }[]) {
  return participants.flatMap(({ customerId }) => (customerId ? [customerRoom(String(customerId))] : []));
}

/** Tells everyone in a table session to fetch it again, for example when a friend joins or the host ends it. */
export function notifySessionChanged(participants: { customerId?: unknown }[]) {
  const rooms = participantRooms(participants);
  if (rooms.length === 0) return;
  io?.to(rooms).emit('session:changed');
}

/** Tells everyone at a table that the shared cart changed (items added, edited, removed, or cleared). */
export function notifyCartUpdated(participants: { customerId?: unknown }[]) {
  const rooms = participantRooms(participants);
  if (rooms.length === 0) return;
  io?.to(rooms).emit('cart:updated');
}

/** Tells everyone at a table that checkout state changed (locked, payment made, turn advanced, paid, or reset). */
export function notifyCheckoutUpdated(participants: { customerId?: unknown }[]) {
  const rooms = participantRooms(participants);
  if (rooms.length === 0) return;
  io?.to(rooms).emit('checkout:updated');
}
