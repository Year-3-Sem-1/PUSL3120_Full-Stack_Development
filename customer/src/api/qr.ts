import { apiRequest } from "./client.ts";

export interface ScannedTable {
  label: string;
  hall: string;
  tableType: "walk-in" | "reservable";
  capacity: number;
  state: "available" | "occupied" | "cleaning" | "inactive";
}

export async function getScannedTable(qrToken: string, signal?: AbortSignal): Promise<ScannedTable> {
  const data = await apiRequest<{ table: ScannedTable }>(`/api/qr/${encodeURIComponent(qrToken)}`, { auth: false, signal });
  return data.table;
}

export interface TableSession {
  id: string;
  partySize: number;
  endsAt: string;
  isHost: boolean;
  /** True for the host of a booking that is about to end. */
  canExtend: boolean;
  /** Only the host gets it, and only for a group. */
  joinPin: string | null;
  participants: { name: string; isHost: boolean }[];
}

export interface ActiveTableSession {
  id: string;
  qrToken: string;
  tableLabel: string;
  hall: string;
  visitType: "walk-in" | "reservation";
  partySize: number;
  endsAt: string;
  isHost: boolean;
  currentRound: number;
  cartStatus: "open" | "in-checkout" | "closed";
  itemCount: number;
}

/** Returns any ongoing seated session the logged-in customer is part of, or null. */
export async function getMyActiveSession(signal?: AbortSignal): Promise<ActiveTableSession | null> {
  const data = await apiRequest<{ session: ActiveTableSession | null }>("/api/qr/active-session", { signal });
  return data.session;
}

/** The customer's session at this table, or null if they are not part of it. */
export async function getMySession(qrToken: string, signal?: AbortSignal): Promise<TableSession | null> {
  const data = await apiRequest<{ session: TableSession | null }>(`/api/qr/${qrToken}/session`, { signal });
  return data.session;
}

/** Starts the session of the customer's booking at this table. */
export async function checkIn(qrToken: string, password: string): Promise<TableSession> {
  const data = await apiRequest<{ session: TableSession }>(`/api/qr/${qrToken}/check-in`, {
    method: "POST",
    body: { password },
  });
  return data.session;
}

/** Asks the tablet to show the start code. The answer only says how long it stays there. */
export async function requestStartCode(qrToken: string): Promise<number> {
  const data = await apiRequest<{ expiresInSeconds: number }>(`/api/qr/${qrToken}/start-code`, { method: "POST" });
  return data.expiresInSeconds;
}

/** Starts a dine-in session with the code from the tablet. */
export async function startDineIn(qrToken: string, input: { code: string; partySize: number }): Promise<TableSession> {
  const data = await apiRequest<{ session: TableSession }>(`/api/qr/${qrToken}/start`, { method: "POST", body: input });
  return data.session;
}

/** Keeps a booked table for 20 more minutes. */
export async function extendSession(qrToken: string): Promise<TableSession> {
  const data = await apiRequest<{ session: TableSession }>(`/api/qr/${qrToken}/extend`, { method: "POST" });
  return data.session;
}

/** Ends the session for everyone at the table. */
export async function endSession(qrToken: string): Promise<void> {
  await apiRequest<void>(`/api/qr/${qrToken}/end`, { method: "POST" });
}

/** Joins the session at this table with the host's PIN. */
export async function joinSession(qrToken: string, pin: string): Promise<TableSession> {
  const data = await apiRequest<{ session: TableSession }>(`/api/qr/${qrToken}/join`, { method: "POST", body: { pin } });
  return data.session;
}
