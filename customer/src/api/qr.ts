import { apiRequest } from "./client.ts";

export interface ScannedTable {
  label: string;
  hall: string;
  tableType: "walk-in" | "reservable";
  capacity: number;
  state: "available" | "occupied" | "cleaning" | "inactive";
}

export async function getScannedTable(qrToken: string, signal?: AbortSignal): Promise<ScannedTable> {
  const data = await apiRequest<{ table: ScannedTable }>(`/api/qr/${qrToken}`, { auth: false, signal });
  return data.table;
}

export interface TableSession {
  id: string;
  partySize: number;
  endsAt: string;
  isHost: boolean;
  /** Only the host gets it, and only for a group. */
  joinPin: string | null;
  participants: { name: string; isHost: boolean }[];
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

/** Joins the session at this table with the host's PIN. */
export async function joinSession(qrToken: string, pin: string): Promise<TableSession> {
  const data = await apiRequest<{ session: TableSession }>(`/api/qr/${qrToken}/join`, { method: "POST", body: { pin } });
  return data.session;
}
