/**
 * Updates the list on screen. Tables that were just taken keep their place, so
 * the buttons don't move while someone is about to press one.
 */
export function updateTables<T extends { id: string }>(shown: T[], free: T[]): (T & { isTaken: boolean })[] {
  const freeIds = new Set(free.map((table) => table.id));
  const shownIds = new Set(shown.map((table) => table.id));
  const added = free.filter((table) => !shownIds.has(table.id));
  return [...shown, ...added].map((table) => ({ ...table, isTaken: !freeIds.has(table.id) }));
}

/** The day at the restaurant, e.g. "Mon, Jan 11". */
export function formatBookingDay(startsAt: string, timezone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: timezone,
  }).format(new Date(startsAt));
}

/** The time on the restaurant's clock, e.g. "7:00 PM", even if the customer is abroad. */
export function formatBookingTime(startsAt: string, timezone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: timezone,
  }).format(new Date(startsAt));
}

/** The time on the customer's own clock, for things happening right now. */
export function formatLocalTime(date: string): string {
  return formatBookingTime(date, Intl.DateTimeFormat().resolvedOptions().timeZone);
}
