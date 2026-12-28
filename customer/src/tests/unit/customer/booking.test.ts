import { formatBookingDay, formatBookingTime } from "../../../utils/booking.ts";

describe("formatBookingDay", () => {
  it("uses the restaurant's day, even when it is still the day before elsewhere", () => {
    const earlyMondayInColombo = "2027-01-10T20:00:00.000Z";

    expect(formatBookingDay(earlyMondayInColombo, "Asia/Colombo")).toBe("Mon, Jan 11");
    expect(formatBookingDay(earlyMondayInColombo, "Europe/London")).toBe("Sun, Jan 10");
  });
});

describe("formatBookingTime", () => {
  it("uses the restaurant's clock, not the customer's", () => {
    const sevenInColombo = "2027-01-11T13:30:00.000Z";

    expect(formatBookingTime(sevenInColombo, "Asia/Colombo")).toMatch(/^7:00\sPM$/);
    expect(formatBookingTime(sevenInColombo, "Europe/London")).toMatch(/^1:30\sPM$/);
  });
});
