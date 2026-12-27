import { localTime } from '../model/persistence.js';

// How long a table is cleaned after each visit before the next one can start.
export const cleaningMinutes = 15;
export const maxDaysAhead = 14;

type TimeRange = { startsAt: Date; endsAt: Date };
type BookingWindow = { weekday: number; startMinute: number; endMinute: number };

/** When the table is ready again: the end of the visit plus cleaning. */
export function tableFreeAt(visit: TimeRange) {
  return new Date(visit.endsAt.getTime() + cleaningMinutes * 60_000);
}

/** True if two visits can't both have the same table, counting cleaning time. */
export function bookingsClash(first: TimeRange, second: TimeRange) {
  return first.startsAt < tableFreeAt(second) && second.startsAt < tableFreeAt(first);
}

/** True if the whole visit fits inside the restaurant's booking hours. */
export function fitsBookingHours(visit: TimeRange, bookingHours: BookingWindow[], timezone: string) {
  const start = localTime(visit.startsAt, timezone);
  const visitMinutes = (visit.endsAt.getTime() - visit.startsAt.getTime()) / 60_000;
  const endMinute = start.minute + visitMinutes;

  return bookingHours.some(
    (window) => window.weekday === start.weekday && start.minute >= window.startMinute && endMinute <= window.endMinute,
  );
}

/** True if the date is after the last day customers can book. */
export function isTooFarAhead(startsAt: Date, now: Date, timezone: string) {
  const lastDay = new Date(now.getTime() + maxDaysAhead * 24 * 60 * 60_000);
  return localTime(startsAt, timezone).date > localTime(lastDay, timezone).date;
}
