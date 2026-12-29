import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import QRCode from "qrcode";
import { MemoryRouter } from "react-router-dom";
import * as floorsApi from "../../../api/floors.ts";
import type { FloorTable } from "../../../types/liveFloors.ts";
import { LiveFloorsPage } from "../../../pages/LiveFloorsPage.tsx";

jest.mock("../../../api/floors.ts", () => ({
  listFloorTables: jest.fn(),
  seedFloorTables: jest.fn(),
  createFloorTable: jest.fn(),
  updateFloorTable: jest.fn(),
  deleteFloorTable: jest.fn(),
  startWalkInTableSession: jest.fn(),
  seatTableReservation: jest.fn(),
  releaseTableReservation: jest.fn(),
  updateTableSplitMode: jest.fn(),
  forceCloseTableSession: jest.fn(),
  markTableReady: jest.fn(),
  unpairTableScreen: jest.fn(),
}));

jest.mock("qrcode", () => ({
  __esModule: true,
  default: {
    toDataURL: jest.fn(async () => "data:image/png;base64,FAKEQR"),
    toString: jest.fn(async () => "<svg><rect /></svg>"),
  },
}));

jest.mock("sonner", () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
  },
}));

const sampleTables: FloorTable[] = [
  {
    id: "table-w-01",
    label: "W-01",
    hallType: "walk-in",
    capacity: 4,
    qrCodeSlug: "restora-w-01",
    isActive: true,
    status: "free",
    session: null,
    upcomingReservation: null,
  },
  {
    id: "table-w-03",
    label: "W-03",
    hallType: "walk-in",
    capacity: 2,
    qrCodeSlug: "restora-w-03",
    isActive: true,
    status: "in-checkout",
    session: {
      visitId: "visit-w-03",
      joinPin: "7402",
      visitType: "walk-in",
      hostName: "Amaya",
      groupMembers: [
        { id: "m1", name: "Amaya", isHost: true },
        { id: "m2", name: "Kasun", isHost: false },
      ],
      currentRound: 1,
      items: [{ id: "i1", name: "Caesar Salad", quantity: 1, unitPriceLkr: 750 }],
      splitMode: "percentage",
      paidLkr: 250,
    },
    upcomingReservation: null,
  },
  {
    id: "table-r-01",
    label: "R-01",
    hallType: "reservable",
    capacity: 4,
    qrCodeSlug: "restora-r-01",
    isActive: true,
    status: "seated",
    session: {
      visitId: "visit-r-01",
      joinPin: "4829",
      visitType: "reservation",
      hostName: "Sandev",
      groupMembers: [
        { id: "m3", name: "Sandev", isHost: true },
        { id: "m4", name: "Kavindu", isHost: false },
      ],
      currentRound: 2,
      items: [{ id: "i2", name: "Margherita Pizza", quantity: 1, unitPriceLkr: 1800 }],
      splitMode: "free-queue",
      paidLkr: 0,
    },
    upcomingReservation: null,
  },
];

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <LiveFloorsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("LiveFloorsPage (Admin Frontend Interactions, Validation & Live Sync)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
    jest.mocked(floorsApi.listFloorTables).mockResolvedValue(sampleTables);
  });

  it("FE-01: toggles live sync polling and automatically refetches every 5s when active", async () => {
    jest.useFakeTimers({ advanceTimers: true });
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

    renderPage();

    await waitFor(() => expect(floorsApi.listFloorTables).toHaveBeenCalledTimes(1));

    await act(async () => {
      await jest.advanceTimersByTimeAsync(5100);
    });
    expect(floorsApi.listFloorTables).toHaveBeenCalledTimes(2);

    const syncToggle = screen.getByRole("button", { name: /Live sync \(5s\)/i });
    await user.click(syncToggle);
    expect(screen.getByRole("button", { name: /Auto-sync paused/i })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    await act(async () => {
      await jest.advanceTimersByTimeAsync(6000);
    });
    expect(floorsApi.listFloorTables).toHaveBeenCalledTimes(2);
  });

  it("FE-02: filters tables by search query (host/PIN), hall tab, and status pill", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByRole("button", { name: /Inspect table W-01/i });

    const searchInput = screen.getByLabelText("Search tables");
    await user.type(searchInput, "4829");
    expect(screen.getByRole("button", { name: /Inspect table R-01/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Inspect table W-01/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(screen.getByRole("button", { name: /Inspect table W-01/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Hall B – Reservable/i }));
    expect(screen.queryByRole("region", { name: /Hall A – Walk-In/i })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: /Hall B – Reservable/i })).toBeInTheDocument();
  });

  it("FE-03: validates Add Table form (short ID, invalid capacity, duplicate ID) and submits valid table", async () => {
    const user = userEvent.setup();
    jest.mocked(floorsApi.createFloorTable).mockResolvedValue({
      id: "table-w-07",
      label: "W-07",
      hallType: "walk-in",
      capacity: 6,
      qrCodeSlug: "restora-w-07",
      isActive: true,
      status: "free",
      session: null,
      upcomingReservation: null,
    });

    renderPage();
    await screen.findByRole("button", { name: /Inspect table W-01/i });

    await user.click(screen.getByRole("button", { name: /Add Table/i }));
    const dialog = await screen.findByRole("dialog", { name: /Add New Table/i });

    const labelInput = within(dialog).getByLabelText(/Table ID/i);
    const capacityInput = within(dialog).getByLabelText(/Seat Capacity/i);

    // Invalid short label
    await user.clear(labelInput);
    await user.type(labelInput, "A");
    await user.click(within(dialog).getByRole("button", { name: /Create Table/i }));
    expect(await within(dialog).findByText(/Table ID must be at least 2 characters/i)).toBeInTheDocument();
    expect(floorsApi.createFloorTable).not.toHaveBeenCalled();

    // Duplicate label
    await user.clear(labelInput);
    await user.type(labelInput, "W-01");
    await user.click(within(dialog).getByRole("button", { name: /Create Table/i }));
    expect(await within(dialog).findByText(/already exists/i)).toBeInTheDocument();
    expect(floorsApi.createFloorTable).not.toHaveBeenCalled();

    // Valid creation
    await user.clear(labelInput);
    await user.type(labelInput, "w-07");
    await user.clear(capacityInput);
    await user.type(capacityInput, "6");
    await user.click(within(dialog).getByRole("button", { name: /Create Table/i }));

    await waitFor(() =>
      expect(floorsApi.createFloorTable).toHaveBeenCalledWith(
        {
          label: "W-07",
          hallType: "walk-in",
          capacity: 6,
          isActive: true,
        },
        expect.anything(),
      ),
    );
  });

  it("FE-04: opens Edit Table, deletes free table after confirmation, and blocks deleting occupied table", async () => {
    const user = userEvent.setup();
    jest.mocked(floorsApi.deleteFloorTable).mockResolvedValue({
      deletedId: "table-w-01",
      label: "W-01",
    });

    renderPage();
    const freeCard = await screen.findByRole("button", { name: /Inspect table W-01/i });

    await user.click(within(freeCard).getByRole("button", { name: /Edit Table/i }));
    const editDialog = await screen.findByRole("dialog", { name: /Edit Table W-01/i });

    await user.click(within(editDialog).getByRole("button", { name: /Delete Table/i }));
    const confirmDialog = await screen.findByRole("dialog", { name: /Delete Table W-01\?/i });
    await user.click(within(confirmDialog).getByRole("button", { name: /Delete Table/i }));

    await waitFor(() =>
      expect(floorsApi.deleteFloorTable).toHaveBeenCalledWith("table-w-01", expect.anything()),
    );

    // Occupied table should disable Delete Table inside Edit modal
    const busyCard = screen.getByRole("button", { name: /Inspect table R-01/i });
    await user.click(within(busyCard).getByRole("button", { name: /Edit Table/i }));
    const busyEditDialog = await screen.findByRole("dialog", { name: /Edit Table R-01/i });
    expect(within(busyEditDialog).getByRole("button", { name: /Delete Table/i })).toBeDisabled();
  });

  it("FE-05: inspects occupied table, updates split mode, and force-closes session via confirmation", async () => {
    const user = userEvent.setup();
    jest.mocked(floorsApi.updateTableSplitMode).mockResolvedValue(sampleTables[2]);
    jest.mocked(floorsApi.forceCloseTableSession).mockResolvedValue({
      ...sampleTables[2],
      status: "free",
      session: null,
    });

    renderPage();
    await user.click(await screen.findByRole("button", { name: /Inspect table R-01/i }));

    const drawer = await screen.findByRole("dialog", { name: /Table R-01 inspector/i });
    const splitSelect = within(drawer).getByLabelText(/Split Mode/i);
    await user.selectOptions(splitSelect, "percentage");

    await waitFor(() =>
      expect(floorsApi.updateTableSplitMode).toHaveBeenCalledWith("table-r-01", "percentage"),
    );

    await user.click(within(drawer).getByRole("button", { name: /Force Close Session/i }));
    const confirmDialog = await screen.findByRole("dialog", { name: /Force close Table R-01\?/i });
    await user.click(within(confirmDialog).getByRole("button", { name: /Force Close Session/i }));

    await waitFor(() =>
      expect(floorsApi.forceCloseTableSession).toHaveBeenCalledWith(
        "table-r-01",
        expect.anything(),
      ),
    );
  });

  it("ends cleaning early with Mark Ready", async () => {
    const user = userEvent.setup();
    const cleaning = { ...sampleTables[0], status: "cleaning" as const, cleaningUntil: new Date().toISOString() };
    jest.mocked(floorsApi.listFloorTables).mockResolvedValue([cleaning]);
    jest.mocked(floorsApi.markTableReady).mockResolvedValue(sampleTables[0]);

    renderPage();
    await user.click(await screen.findByRole("button", { name: /Inspect table W-01/i }));
    const drawer = await screen.findByRole("dialog", { name: /Table W-01 inspector/i });
    expect(within(drawer).queryByRole("button", { name: /Seat Walk-In Party/i })).not.toBeInTheDocument();
    await user.click(within(drawer).getByRole("button", { name: "Mark Ready" }));

    await waitFor(() => expect(floorsApi.markTableReady).toHaveBeenCalledWith("table-w-01", expect.anything()));
  });

  it("FE-06: validates Quick Seat Walk-In on free table and starts session with valid input", async () => {
    const user = userEvent.setup();
    jest.mocked(floorsApi.startWalkInTableSession).mockResolvedValue({
      ...sampleTables[0],
      status: "seated",
    });

    renderPage();
    await user.click(await screen.findByRole("button", { name: /Inspect table W-01/i }));

    const drawer = await screen.findByRole("dialog", { name: /Table W-01 inspector/i });
    const hostInput = within(drawer).getByLabelText(/Host Name/i);
    const partyInput = within(drawer).getByLabelText(/Party Size/i);

    await user.type(hostInput, "A");
    await user.click(within(drawer).getByRole("button", { name: /Seat Walk-In Party/i }));
    expect(floorsApi.startWalkInTableSession).not.toHaveBeenCalled();

    await user.clear(hostInput);
    await user.type(hostInput, "Kavindu");
    await user.clear(partyInput);
    await user.type(partyInput, "3");
    await user.click(within(drawer).getByRole("button", { name: /Seat Walk-In Party/i }));

    await waitFor(() =>
      expect(floorsApi.startWalkInTableSession).toHaveBeenCalledWith("table-w-01", {
        hostName: "Kavindu",
        partySize: 3,
      }),
    );
  });

  it("FE-07: generates real scannable QR code and destination link on View QR", async () => {
    const user = userEvent.setup();
    renderPage();

    const freeCard = await screen.findByRole("button", { name: /Inspect table W-01/i });
    await user.click(within(freeCard).getByRole("button", { name: /View QR/i }));

    const qrDialog = await screen.findByRole("dialog", { name: /Table W-01 QR Code/i });
    await waitFor(() => {
      expect(QRCode.toDataURL).toHaveBeenCalledWith(
        "http://localhost:5175/t/restora-w-01",
        expect.any(Object),
      );
      expect(QRCode.toString).toHaveBeenCalledWith(
        "http://localhost:5175/t/restora-w-01",
        expect.objectContaining({ type: "svg" }),
      );
    });

    const destinationLink = within(qrDialog).getByRole("link", { name: /Open QR Destination/i });
    expect(destinationLink).toHaveAttribute("href", "http://localhost:5175/t/restora-w-01");
    expect(within(qrDialog).getByAltText(/Scannable QR code for Table W-01/i)).toBeInTheDocument();
  });
  it("FE-08: unpairs a paired table screen after confirmation", async () => {
    const user = userEvent.setup();
    const now = new Date().toISOString();
    const pairedTable: FloorTable = {
      ...sampleTables[0],
      displayDevice: { pairedAt: now, lastSeenAt: now },
    };
    jest.mocked(floorsApi.listFloorTables).mockResolvedValue([pairedTable, ...sampleTables.slice(1)]);
    jest.mocked(floorsApi.unpairTableScreen).mockResolvedValue({ ...pairedTable, displayDevice: null });

    renderPage();
    const card = await screen.findByRole("button", { name: /Inspect table W-01/i });
    expect(within(card).getByText(/Screen online/i)).toBeInTheDocument();

    await user.click(within(card).getByRole("button", { name: /Unpair screen/i }));
    const confirmDialog = await screen.findByRole("dialog", { name: /Unpair the screen on Table W-01\?/i });
    await user.click(within(confirmDialog).getByRole("button", { name: /Unpair Screen/i }));

    await waitFor(() =>
      expect(floorsApi.unpairTableScreen).toHaveBeenCalledWith("table-w-01", expect.anything()),
    );
  });
});
