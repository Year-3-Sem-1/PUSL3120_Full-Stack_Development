import { formatBookingDay, formatBookingTime } from "../../../utils/booking.ts";

describe("formatBookingDay", () => {
  it("shows the weekday, month and day", () => {
    expect(formatBookingDay("2027-01-11")).toBe("Mon, Jan 11");
  });
});

describe("formatBookingTime", () => {
  it("uses the restaurant's clock, not the customer's", () => {
    const sevenInColombo = "2027-01-11T13:30:00.000Z";

    expect(formatBookingTime(sevenInColombo, "Asia/Colombo")).toMatch(/^7:00\sPM$/);
    expect(formatBookingTime(sevenInColombo, "Europe/London")).toMatch(/^1:30\sPM$/);
  });
});
