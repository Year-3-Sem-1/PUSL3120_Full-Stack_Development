import { buildOpeningHours, formatMinuteOfDay, getTodayIndex } from "../../../utils/hours.ts";

describe("formatMinuteOfDay", () => {
  it("formats midnight (0 and 1440) and noon (720)", () => {
    expect(formatMinuteOfDay(0)).toBe("12:00 AM");
    expect(formatMinuteOfDay(1440)).toBe("12:00 AM");
    expect(formatMinuteOfDay(720)).toBe("12:00 PM");
  });

  it("formats morning and evening times with zero-padded minutes", () => {
    expect(formatMinuteOfDay(605)).toBe("10:05 AM");
    expect(formatMinuteOfDay(660)).toBe("11:00 AM");
    expect(formatMinuteOfDay(1320)).toBe("10:00 PM");
    expect(formatMinuteOfDay(1439)).toBe("11:59 PM");
  });
});

describe("buildOpeningHours", () => {
  it("marks every weekday as Closed when bookingHours is empty", () => {
    const hours = buildOpeningHours([]);
    expect(hours).toHaveLength(7);
    for (const entry of hours) {
      expect(entry.hours).toBe("Closed");
    }
  });

  it("formats single and multiple windows per day in chronological order", () => {
    const hours = buildOpeningHours([
      { weekday: 1, startMinute: 660, endMinute: 1320 },
      { weekday: 5, startMinute: 1080, endMinute: 1380 },
      { weekday: 5, startMinute: 660, endMinute: 900 },
    ]);

    expect(hours[0]).toEqual({ day: "Sunday", hours: "Closed" });
    expect(hours[1]).toEqual({ day: "Monday", hours: "11:00 AM – 10:00 PM" });
    expect(hours[5]).toEqual({ day: "Friday", hours: "11:00 AM – 3:00 PM, 6:00 PM – 11:00 PM" });
  });
});

describe("getTodayIndex", () => {
  it("returns a valid weekday index for a known timezone", () => {
    const index = getTodayIndex("Asia/Colombo");
    expect(index).toBeGreaterThanOrEqual(0);
    expect(index).toBeLessThanOrEqual(6);
  });

  it("falls back safely when timezone is invalid or omitted", () => {
    const expected = new Date().getDay();
    expect(getTodayIndex("Invalid/Timezone")).toBe(expected);
    expect(getTodayIndex()).toBe(expected);
  });
});
