export interface WeeklyWindow {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

export interface OpeningHour {
  day: string;
  hours: string;
}

export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export function formatMinuteOfDay(minute: number): string {
  const normalized = minute === 1440 ? 0 : minute;
  const hours24 = Math.floor(normalized / 60);
  const mins = normalized % 60;
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 || 12;
  return `${hours12}:${String(mins).padStart(2, "0")} ${period}`;
}

export function buildOpeningHours(bookingHours: WeeklyWindow[]): OpeningHour[] {
  const grouped = new Map<number, WeeklyWindow[]>();
  for (const window of bookingHours) {
    const list = grouped.get(window.weekday) ?? [];
    list.push(window);
    grouped.set(window.weekday, list);
  }

  return WEEKDAY_NAMES.map((day, weekday) => {
    const windows = grouped.get(weekday);
    if (!windows || windows.length === 0) {
      return { day, hours: "Closed" };
    }
    const formatted = [...windows]
      .sort((a, b) => a.startMinute - b.startMinute)
      .map((slot) => `${formatMinuteOfDay(slot.startMinute)} – ${formatMinuteOfDay(slot.endMinute)}`)
      .join(", ");
    return { day, hours: formatted };
  });
}

export function getTodayIndex(timezone?: string): number {
  if (!timezone) return new Date().getDay();
  try {
    const weekday = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "long" }).format(new Date());
    const index = WEEKDAY_NAMES.findIndex((name) => name === weekday);
    return index >= 0 ? index : new Date().getDay();
  } catch {
    return new Date().getDay();
  }
}
