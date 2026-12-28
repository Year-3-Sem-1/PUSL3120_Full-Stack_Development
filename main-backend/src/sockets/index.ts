import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { findTableByDeviceToken } from '../services/table-display.js';

// Sockets are only a doorbell: they say "something changed" and the app then
// fetches the new data through the normal API. No data is sent through them.
interface ServerEvents {
  'table:changed': () => void;
}

type SocketServer = Server<Record<string, never>, ServerEvents, Record<string, never>, { tableId: string }>;

let io: SocketServer | null = null;

const tableRoom = (tableId: string) => `table:${tableId}`;

/** Adds web sockets to the HTTP server. Under /api so the existing proxies pass them on. */
export function startSockets(server: HttpServer) {
  const sockets: SocketServer = new Server(server, { path: '/api/socket.io', serveClient: false });

  // Runs once for every new connection, before it is accepted.
  sockets.use(async (socket, next) => {
    try {
      const found = await findTableByDeviceToken(socket.handshake.auth.deviceToken);
      if (!found) return next(new Error('DEVICE_NOT_PAIRED'));
      socket.data.tableId = found.table.id;
      next();
    } catch {
      next(new Error('INTERNAL_ERROR'));
    }
  });

  sockets.on('connection', (socket) => {
    void socket.join(tableRoom(socket.data.tableId));
  });

  io = sockets;
  return sockets;
}

/** Tells the screens of one table to fetch it again. Does nothing if sockets are not running. */
export function notifyTableChanged(tableId: string) {
  io?.to(tableRoom(tableId)).emit('table:changed');
}
