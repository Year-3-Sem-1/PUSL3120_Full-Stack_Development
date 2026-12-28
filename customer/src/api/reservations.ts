import { apiRequest } from "./client.ts";

export interface BookingTimes {
  timezone: string;
  days: { date: string; times: string[] }[];
}

export interface FreeTable {
  id: string;
  label: string;
  hall: string;
  capacity: number;
}

export function getBookingTimes(signal?: AbortSignal): Promise<BookingTimes> {
  return apiRequest<BookingTimes>("/api/reservations/times", { signal });
}

export async function getFreeTables(startsAt: string, partySize: number, signal?: AbortSignal): Promise<FreeTable[]> {
  const query = new URLSearchParams({ startsAt, partySize: String(partySize) });
  const data = await apiRequest<{ tables: FreeTable[] }>(`/api/reservations/free-tables?${query}`, { signal });
  return data.tables;
}
