import { isQrToken, sessionMessage, tableAction } from "../../../utils/table-qr.ts";

describe("isQrToken", () => {
  it("accepts the 43-character token a tablet shows", () => {
    expect(isQrToken("aB3_-".repeat(8) + "xyz")).toBe(true);
  });

  it("rejects old printed codes and tokens of the wrong length", () => {
    expect(isQrToken("restora-w-01")).toBe(false);
    expect(isQrToken("a".repeat(42))).toBe(false);
    expect(isQrToken("a".repeat(44))).toBe(false);
    expect(isQrToken("")).toBe(false);
  });
});

describe("sessionMessage", () => {
  const endsAt = "2027-01-02T09:30:00.000Z";

  it("says how many people a dine-in session is for", () => {
    expect(sessionMessage("walk-in", { partySize: 1, endsAt })).toMatch(/for yourself/);
    expect(sessionMessage("walk-in", { partySize: 3, endsAt })).toMatch(/group of 3/);
  });

  it("only gives an end time for reservations", () => {
    expect(sessionMessage("reservable", { partySize: 3, endsAt })).toMatch(/until/);
    expect(sessionMessage("walk-in", { partySize: 3, endsAt })).not.toMatch(/until/);
  });
});

describe("tableAction", () => {
  it("offers to start ordering at a free walk-in table", () => {
    expect(tableAction({ tableType: "walk-in", state: "available" }).label).toBe("Start ordering");
  });

  it("offers check-in at a free reservable table", () => {
    expect(tableAction({ tableType: "reservable", state: "available" }).label).toBe("Check in");
  });

  it.each(["walk-in", "reservable"] as const)("offers to join an occupied %s table", (tableType) => {
    expect(tableAction({ tableType, state: "occupied" }).label).toBe("Join this table");
  });

  it.each(["cleaning", "inactive"] as const)("shows a message but no button while %s", (state) => {
    const action = tableAction({ tableType: "walk-in", state });
    expect(action.label).toBeNull();
    expect(action.message).not.toBe("");
  });
});