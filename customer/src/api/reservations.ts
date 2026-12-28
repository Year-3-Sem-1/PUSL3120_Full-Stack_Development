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

export interface HeldReservation {
  id: string;
  startsAt: string;
  endsAt: string;
  heldUntil: string;
}

/** Holds the table and emails the customer a code. */
export async function holdTable(input: {
  tableId: string;
  startsAt: string;
  partySize: number;
}): Promise<HeldReservation> {
  const data = await apiRequest<{ reservation: HeldReservation }>("/api/reservations", { method: "POST", body: input });
  return data.reservation;
}

export async function resendReservationCode(id: string): Promise<void> {
  await apiRequest(`/api/reservations/${id}/resend-code`, { method: "POST" });
}

export async function confirmReservation(id: string, code: string): Promise<void> {
  await apiRequest(`/api/reservations/${id}/confirm`, { method: "POST", body: { code } });
}
