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

/** `changingId` is the booking being changed, so its own table and time count as free. */
export async function getFreeTables(
  { startsAt, partySize, changingId }: { startsAt: string; partySize: number; changingId?: string },
  signal?: AbortSignal,
): Promise<FreeTable[]> {
  const query = new URLSearchParams({ startsAt, partySize: String(partySize) });
  if (changingId) query.set("changingId", changingId);
  const data = await apiRequest<{ tables: FreeTable[] }>(`/api/reservations/free-tables?${query}`, { signal });
  return data.tables;
}

interface BookingInput {
  tableId: string;
  startsAt: string;
  partySize: number;
}

export interface HeldReservation {
  id: string;
  startsAt: string;
  endsAt: string;
  heldUntil: string;
}

/** Holds the table and emails the customer a code. */
export async function holdTable(input: BookingInput): Promise<HeldReservation> {
  const data = await apiRequest<{ reservation: HeldReservation }>("/api/reservations", { method: "POST", body: input });
  return data.reservation;
}

export async function resendReservationCode(id: string): Promise<void> {
  await apiRequest(`/api/reservations/${id}/resend-code`, { method: "POST" });
}

export async function confirmReservation(id: string, code: string): Promise<void> {
  await apiRequest(`/api/reservations/${id}/confirm`, { method: "POST", body: { code } });
}

export interface Reservation {
  id: string;
  startsAt: string;
  endsAt: string;
  partySize: number;
  table: FreeTable | null;
  canChange: boolean;
}

export interface MyReservations {
  timezone: string;
  reservations: Reservation[];
}

export function getMyReservations(signal?: AbortSignal): Promise<MyReservations> {
  return apiRequest<MyReservations>("/api/reservations", { signal });
}

export async function changeReservation(id: string, input: BookingInput): Promise<void> {
  await apiRequest(`/api/reservations/${id}`, { method: "PUT", body: input });
}

export async function cancelReservation(id: string): Promise<void> {
  await apiRequest(`/api/reservations/${id}`, { method: "DELETE" });
}
