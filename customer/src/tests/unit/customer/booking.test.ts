import { formatBookingDay, formatBookingTime, updateTables } from "../../../utils/booking.ts";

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

describe("updateTables", () => {
  const [a, b, c] = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const summary = (tables: { id: string; isTaken: boolean }[]) =>
    tables.map(({ id, isTaken }) => `${id} ${isTaken ? "taken" : "free"}`);

  it("shows every free table at first", () => {
    expect(summary(updateTables([], [a, b]))).toEqual(["a free", "b free"]);
  });

  it("keeps a table that was taken in its place", () => {
    expect(summary(updateTables([a, b, c], [a, c]))).toEqual(["a free", "b taken", "c free"]);
  });

  it("adds new tables at the end, so the others don't move", () => {
    expect(summary(updateTables([b, c], [a, b, c]))).toEqual(["b free", "c free", "a free"]);
  });

  it("makes a taken table free again when it is released", () => {
    expect(summary(updateTables(updateTables([a, b], [a]), [a, b]))).toEqual(["a free", "b free"]);
  });
});
