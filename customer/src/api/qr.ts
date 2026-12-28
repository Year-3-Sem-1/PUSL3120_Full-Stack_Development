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
