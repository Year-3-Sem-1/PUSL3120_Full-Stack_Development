import { io } from "socket.io-client";

/**
 * Keeps a line open to the server for this tablet's table. `onChange` runs when
 * the server says the table changed, and each time the line (re)connects, in
 * case something changed while it was down.
 */
export function openTableSocket(deviceToken: string, onChange: () => void) {
  const socket = io({ path: "/api/socket.io", auth: { deviceToken } });
  socket.on("connect", onChange);
  socket.on("table:changed", onChange);
  return socket;
}