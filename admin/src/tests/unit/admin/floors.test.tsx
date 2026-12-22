import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ActiveSession, FloorTable } from "../../../types/liveFloors.ts";
import { TableCard } from "../../../components/live-floors/TableCard.tsx";
import { TableFormModal } from "../../../components/live-floors/TableFormModal.tsx";
import {
  SCREEN_OFFLINE_AFTER_MS,
  formatLkr,
  getScreenStatus,
  getSessionRemainingLkr,
  getSessionTotalLkr,
} from "../../../components/live-floors/statusConfig.ts";

const mockSession: ActiveSession = {
  visitId: "visit-1",
  joinPin: "4829",
  visitType: "reservation",
  hostName: "Sandev",
  groupMembers: [
    { id: "m1", name: "Sandev", isHost: true },
    { id: "m2", name: "Kavindu", isHost: false },
  ],
  currentRound: 2,
  items: [
    { id: "i1", name: "Margherita Pizza", quantity: 1, unitPriceLkr: 1800 },
    { id: "i2", name: "Iced Tea", quantity: 2, unitPriceLkr: 825 },
  ],
  splitMode: "free-queue",
  paidLkr: 1000,
};

const mockTable: FloorTable = {
  id: "table-r-01",
  label: "R-01",
  hallType: "reservable",
  capacity: 4,
  qrCodeSlug: "restora-r-01",
  isActive: true,
  status: "in-checkout",
  session: mockSession,
  upcomingReservation: null,
};

describe("Live Floors Helpers & Components (Frontend Unit Tests)", () => {
  it("FE-U01: formatLkr, getSessionTotalLkr, and getSessionRemainingLkr compute LKR totals accurately", () => {
    expect(formatLkr(3450)).toBe("LKR 3,450");
    expect(getSessionTotalLkr(null)).toBe(0);
    expect(getSessionTotalLkr(mockSession)).toBe(3450);
    expect(getSessionRemainingLkr(mockSession)).toBe(2450);
    expect(
      getSessionRemainingLkr({ ...mockSession, paidLkr: 5000 }),
    ).toBe(0);
  });

  it("FE-U02: TableCard triggers View QR and Edit Table without triggering card selection", async () => {
    const user = userEvent.setup();
    const onSelect = jest.fn();
    const onViewQr = jest.fn();
    const onEdit = jest.fn();

    render(
      <TableCard
        table={mockTable}
        selected={false}
        onSelect={onSelect}
        onViewQr={onViewQr}
        onEdit={onEdit}
      />,
    );

    await user.click(screen.getByRole("button", { name: /View QR/i }));
    expect(onViewQr).toHaveBeenCalledWith(mockTable);
    expect(onSelect).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /Edit Table/i }));
    expect(onEdit).toHaveBeenCalledWith(mockTable);
    expect(onSelect).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /Inspect table R-01/i }));
    expect(onSelect).toHaveBeenCalledWith(mockTable);
  });

  it("FE-U03: TableFormModal auto-suggests next hall prefix when switching halls and validates duplicates", async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    const onClose = jest.fn();

    render(
      <TableFormModal
        open
        editingTable={null}
        existingLabels={["W-01", "R-01"]}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );

    const labelInput = screen.getByLabelText(/Table ID/i) as HTMLInputElement;
    expect(labelInput.value).toBe("W-02");

    await user.click(screen.getByRole("button", { name: /Hall B – Reservable/i }));
    expect(labelInput.value).toBe("R-02");

    await user.clear(labelInput);
    await user.type(labelInput, "R-01");
    await user.click(screen.getByRole("button", { name: /Create Table/i }));

    expect(await screen.findByText(/Table "R-01" already exists\./i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
  it("FE-U04: getScreenStatus reports online, offline and no screen from the last check-in", () => {
    const now = Date.parse("2026-12-17T10:00:00.000Z");
    const paired = (lastSeenAt: string) => ({
      ...mockTable,
      displayDevice: { pairedAt: "2026-12-17T09:00:00.000Z", lastSeenAt },
    });

    expect(getScreenStatus({ ...mockTable, displayDevice: null }, now)).toBe("none");
    expect(getScreenStatus(mockTable, now)).toBe("none");
    expect(getScreenStatus(paired("2026-12-17T09:59:40.000Z"), now)).toBe("online");
    expect(
      getScreenStatus(paired(new Date(now - SCREEN_OFFLINE_AFTER_MS - 1).toISOString()), now),
    ).toBe("offline");
  });

  it("FE-U05: TableCard shows the screen status and only offers Unpair when a screen is paired", async () => {
    const user = userEvent.setup();
    const onSelect = jest.fn();
    const onUnpairScreen = jest.fn();
    const pairedTable: FloorTable = {
      ...mockTable,
      displayDevice: { pairedAt: new Date().toISOString(), lastSeenAt: new Date().toISOString() },
    };

    const { rerender } = render(
      <TableCard
        table={{ ...mockTable, displayDevice: null }}
        selected={false}
        onSelect={onSelect}
        onViewQr={jest.fn()}
        onEdit={jest.fn()}
        onUnpairScreen={onUnpairScreen}
      />,
    );
    expect(screen.getByText(/No screen/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Unpair screen/i })).not.toBeInTheDocument();

    rerender(
      <TableCard
        table={pairedTable}
        selected={false}
        onSelect={onSelect}
        onViewQr={jest.fn()}
        onEdit={jest.fn()}
        onUnpairScreen={onUnpairScreen}
      />,
    );
    expect(screen.getByText(/Screen online/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Unpair screen/i }));
    expect(onUnpairScreen).toHaveBeenCalledWith(pairedTable);
    expect(onSelect).not.toHaveBeenCalled();
  });
});
