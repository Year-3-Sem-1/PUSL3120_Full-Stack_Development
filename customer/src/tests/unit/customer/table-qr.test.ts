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
  const session = {
    partySize: 3,
    endsAt: "2027-01-02T09:30:00.000Z",
    isHost: true,
    participants: [{ name: "Nimal Perera", isHost: true }],
  };

  it("says how many people a dine-in session is for", () => {
    expect(sessionMessage("walk-in", { ...session, partySize: 1 })).toMatch(/for yourself/);
    expect(sessionMessage("walk-in", session)).toMatch(/group of 3/);
  });

  it.each(["walk-in", "reservable"] as const)("tells a friend at a %s table whose table they joined", (tableType) => {
    expect(sessionMessage(tableType, { ...session, isHost: false })).toBe("You have joined Nimal's table.");
  });

  it("only gives an end time for reservations", () => {
    expect(sessionMessage("reservable", session)).toMatch(/until/);
    expect(sessionMessage("walk-in", session)).not.toMatch(/until/);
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