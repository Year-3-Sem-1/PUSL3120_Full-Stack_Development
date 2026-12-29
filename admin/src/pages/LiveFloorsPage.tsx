import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ApiError } from "../api/client.ts";
import {
  createFloorTable,
  deleteFloorTable,
  forceCloseTableSession,
  unpairTableScreen,
  listFloorTables,
  markTableReady,
  releaseTableReservation,
  seatTableReservation,
  seedFloorTables,
  startWalkInTableSession,
  updateFloorTable,
  updateTableSplitMode,
} from "../api/floors.ts";
import { ConfirmDialog } from "../components/ConfirmDialog.tsx";
import {
  ActivityIcon,
  BellIcon,
  CalendarIcon,
  GridIcon,
  PlusIcon,
  SearchIcon,
  WalkInIcon,
} from "../components/live-floors/FloorIcons.tsx";
import { TableCard } from "../components/live-floors/TableCard.tsx";
import { TableFormModal, type TableFormValues } from "../components/live-floors/TableFormModal.tsx";
import { TableInspectorDrawer } from "../components/live-floors/TableInspectorDrawer.tsx";
import { TableQrModal } from "../components/live-floors/TableQrModal.tsx";
import {
  HALL_LABELS,
  TABLE_STATUS_CONFIG,
  TABLE_STATUS_ORDER,
  formatLkr,
  getSessionRemainingLkr,
  getSessionTotalLkr,
} from "../components/live-floors/statusConfig.ts";
import type {
  FloorNotification,
  FloorTable,
  HallFilter,
  HallType,
  SplitMode,
  TableStatus,
} from "../types/liveFloors.ts";
import { cn } from "../utils/cn.ts";
import { describeApiError, formatNumber } from "../utils/format.ts";

interface HallSectionProps {
  hallType: HallType;
  tables: FloorTable[];
  totalInHall: number;
  isLoading: boolean;
  selectedTableId: string | null;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
  onSelectTable: (table: FloorTable) => void;
  onViewQr: (table: FloorTable) => void;
  onEditTable: (table: FloorTable) => void;
  onUnpairScreen: (table: FloorTable) => void;
}

function HallSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="surface-muted rounded-[1.35rem] p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-2">
              <div className="skeleton h-5 w-16" />
              <div className="skeleton h-3.5 w-14" />
            </div>
            <div className="skeleton h-6 w-20 rounded-full" />
          </div>
          <div className="skeleton mt-4 h-14 w-full rounded-xl" />
          <div className="mt-4 flex gap-2">
            <div className="skeleton h-8 flex-1 rounded-xl" />
            <div className="skeleton h-8 flex-1 rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}

function HallSection({
  hallType,
  tables,
  totalInHall,
  isLoading,
  selectedTableId,
  hasActiveFilters,
  onClearFilters,
  onSelectTable,
  onViewQr,
  onEditTable,
  onUnpairScreen,
}: HallSectionProps) {
  const hallInfo = HALL_LABELS[hallType];

  return (
    <section aria-label={hallInfo.name} className="surface-card animate-fade-up flex flex-col p-5 sm:p-6">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-lavender pb-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-lavender-light text-heading">
            {hallType === "walk-in" ? (
              <WalkInIcon className="h-5 w-5" />
            ) : (
              <CalendarIcon className="h-5 w-5" />
            )}
          </span>
          <div>
            <h2 className="text-heading text-lg font-extrabold tracking-tight">{hallInfo.name}</h2>
            <p className="text-secondary text-xs">{hallInfo.caption}</p>
          </div>
        </div>

        <span className="badge badge-neutral">
          {totalInHall} {totalInHall === 1 ? "Table" : "Tables"}
        </span>
      </header>

      {isLoading ? (
        <HallSkeleton />
      ) : tables.length === 0 ? (
        <div className="surface-muted flex flex-1 flex-col items-center justify-center rounded-2xl px-6 py-12 text-center">
          <p className="text-heading text-sm font-extrabold">No matching tables in {hallInfo.shortName}</p>
          <p className="text-secondary mt-1 max-w-xs text-xs leading-5">
            {hasActiveFilters
              ? "Try clearing your search or status filter to see all tables in this hall."
              : "Add a table to populate this hall."}
          </p>
          {hasActiveFilters ? (
            <button type="button" onClick={onClearFilters} className="btn btn-secondary btn-sm mt-4">
              Clear filters
            </button>
          ) : null}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {tables.map((table) => (
            <TableCard
              key={table.id}
              table={table}
              selected={selectedTableId === table.id}
              onSelect={onSelectTable}
              onViewQr={onViewQr}
              onEdit={onEditTable}
              onUnpairScreen={onUnpairScreen}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function StatMeter({ value, total, tone }: { value: number; total: number; tone: string }) {
  const percent = total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0;
  return (
    <div className="bg-lavender mt-4 h-1.5 w-full overflow-hidden rounded-full">
      <div className={cn("h-full rounded-full transition-all duration-500", tone)} style={{ width: `${percent}%` }} />
    </div>
  );
}

function errorMessageOf(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return describeApiError(error.code, fallback);
  return fallback;
}

export function LiveFloorsPage() {
  const queryClient = useQueryClient();

  const [hallFilter, setHallFilter] = useState<HallFilter>("all");
  const [statusFilter, setStatusFilter] = useState<TableStatus | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLive, setIsLive] = useState(true);
  const [readAlertIds, setReadAlertIds] = useState<string[]>([]);

  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [qrTableId, setQrTableId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<FloorTable | null>(null);
  const [forceCloseTarget, setForceCloseTarget] = useState<FloorTable | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FloorTable | null>(null);
  const [unpairTarget, setUnpairTarget] = useState<FloorTable | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const notificationsRef = useRef<HTMLDivElement>(null);

  const floorsQuery = useQuery({
    queryKey: ["admin", "floors"],
    queryFn: listFloorTables,
    refetchInterval: isLive ? 5000 : false,
  });

  const tables = useMemo(() => floorsQuery.data ?? [], [floorsQuery.data]);

  const syncFloors = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "floors"] });
  };

  useEffect(() => {
    if (!notificationsOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (!notificationsRef.current?.contains(event.target as Node)) {
        setNotificationsOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNotificationsOpen(false);
    };
    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKey);
    };
  }, [notificationsOpen]);

  const notifications = useMemo<FloorNotification[]>(() => {
    const items: FloorNotification[] = [];
    for (const table of tables) {
      if (table.status === "in-checkout" && table.session) {
        const id = `checkout-${table.id}-${table.session.currentRound}`;
        items.push({
          id,
          title: `Table ${table.label} in checkout`,
          detail: `Round ${table.session.currentRound} · ${formatLkr(getSessionRemainingLkr(table.session))} remaining`,
          time: "Live",
          tableId: table.id,
          read: readAlertIds.includes(id),
        });
      } else if (table.status === "reserved-soon" && table.upcomingReservation) {
        const id = `reserved-${table.id}-${table.upcomingReservation.time}`;
        items.push({
          id,
          title: `Reservation soon on ${table.label}`,
          detail: `${table.upcomingReservation.hostName} (${table.upcomingReservation.partySize} Pax) at ${table.upcomingReservation.time}`,
          time: table.upcomingReservation.time,
          tableId: table.id,
          read: readAlertIds.includes(id),
        });
      } else if (table.status === "seated" && table.session) {
        const id = `seated-${table.id}-${table.session.visitId}`;
        items.push({
          id,
          title: `Table ${table.label} active`,
          detail: `${table.session.hostName} · Round ${table.session.currentRound} (${table.session.groupMembers.length} guests)`,
          time: "Active",
          tableId: table.id,
          read: readAlertIds.includes(id),
        });
      }
    }
    return items;
  }, [tables, readAlertIds]);

  const selectedTable = useMemo(
    () => tables.find((table) => table.id === selectedTableId) ?? null,
    [tables, selectedTableId],
  );

  const qrTable = useMemo(
    () => tables.find((table) => table.id === qrTableId) ?? null,
    [tables, qrTableId],
  );

  const unreadCount = useMemo(
    () => notifications.filter((item) => !item.read).length,
    [notifications],
  );

  const statusCounts = useMemo(() => {
    const counts: Record<TableStatus, number> = {
      free: 0,
      seated: 0,
      "in-checkout": 0,
      cleaning: 0,
      "reserved-soon": 0,
      inactive: 0,
    };
    for (const table of tables) {
      counts[table.status] += 1;
    }
    return counts;
  }, [tables]);

  const floorMetrics = useMemo(() => {
    const activeTables = tables.filter((table) => table.isActive);
    const occupiedTables = tables.filter(
      (table) => table.status === "seated" || table.status === "in-checkout",
    );
    const freeTables = tables.filter((table) => table.status === "free");
    const checkoutTables = tables.filter((table) => table.status === "in-checkout");

    const freeSeats = freeTables.reduce((sum, table) => sum + table.capacity, 0);
    const totalActiveSeats = activeTables.reduce((sum, table) => sum + table.capacity, 0);
    const liveRevenueLkr = occupiedTables.reduce(
      (sum, table) => sum + getSessionTotalLkr(table.session),
      0,
    );
    const checkoutDueLkr = checkoutTables.reduce(
      (sum, table) => sum + getSessionRemainingLkr(table.session),
      0,
    );

    return {
      activeCount: activeTables.length,
      occupiedCount: occupiedTables.length,
      freeCount: freeTables.length,
      freeSeats,
      totalActiveSeats,
      checkoutCount: checkoutTables.length,
      checkoutDueLkr,
      liveRevenueLkr,
    };
  }, [tables]);

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const matchesFilters = useMemo(() => {
    return (table: FloorTable) => {
      if (statusFilter && table.status !== statusFilter) return false;
      if (!normalizedSearch) return true;
      const haystacks = [
        table.label,
        table.session?.hostName ?? "",
        table.session?.joinPin ?? "",
        table.upcomingReservation?.hostName ?? "",
        table.upcomingReservation?.joinPin ?? "",
      ];
      return haystacks.some((value) => value.toLowerCase().includes(normalizedSearch));
    };
  }, [statusFilter, normalizedSearch]);

  const walkInAll = useMemo(
    () => tables.filter((table) => table.hallType === "walk-in"),
    [tables],
  );
  const reservableAll = useMemo(
    () => tables.filter((table) => table.hallType === "reservable"),
    [tables],
  );

  const walkInFiltered = useMemo(() => walkInAll.filter(matchesFilters), [walkInAll, matchesFilters]);
  const reservableFiltered = useMemo(
    () => reservableAll.filter(matchesFilters),
    [reservableAll, matchesFilters],
  );

  const existingLabels = useMemo(() => tables.map((table) => table.label), [tables]);
  const hasActiveFilters = Boolean(statusFilter || normalizedSearch);

  /* ---------- Mutations ---------- */

  const createMutation = useMutation({
    mutationFn: createFloorTable,
    onSuccess: (created) => {
      syncFloors();
      setFormOpen(false);
      setEditingTable(null);
      toast.success(`Added Table ${created.label} to ${HALL_LABELS[created.hallType].shortName}.`);
    },
    onError: (error) => {
      toast.error("Could not create table", {
        description: errorMessageOf(error, "Check the table details and try again."),
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, values }: { id: string; values: TableFormValues }) =>
      updateFloorTable(id, values),
    onSuccess: (updated) => {
      syncFloors();
      setFormOpen(false);
      setEditingTable(null);
      toast.success(`Updated Table ${updated.label}.`);
    },
    onError: (error) => {
      toast.error("Could not update table", {
        description: errorMessageOf(error, "Check the table details and try again."),
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteFloorTable,
    onSuccess: (result) => {
      syncFloors();
      if (selectedTableId === result.deletedId) setSelectedTableId(null);
      if (qrTableId === result.deletedId) setQrTableId(null);
      if (editingTable?.id === result.deletedId) {
        setFormOpen(false);
        setEditingTable(null);
      }
      setDeleteTarget(null);
      toast.success(`Deleted Table ${result.label}.`);
    },
    onError: (error) => {
      toast.error("Could not delete table", {
        description: errorMessageOf(error, "Please try again."),
      });
    },
  });

  const walkInMutation = useMutation({
    mutationFn: ({ id, hostName, partySize }: { id: string; hostName: string; partySize: number }) =>
      startWalkInTableSession(id, { hostName, partySize }),
    onSuccess: (updated) => {
      syncFloors();
      toast.success(`Started walk-in session on Table ${updated.label}`, {
        description: updated.session
          ? `Host: ${updated.session.hostName} · Join PIN: ${updated.session.joinPin}`
          : undefined,
      });
    },
    onError: (error) => {
      toast.error("Could not start walk-in session", {
        description: errorMessageOf(error, "Please try again."),
      });
    },
  });

  const seatReservationMutation = useMutation({
    mutationFn: seatTableReservation,
    onSuccess: (updated) => {
      syncFloors();
      toast.success(`Seated party at Table ${updated.label}.`);
    },
    onError: (error) => {
      toast.error("Could not seat reservation", {
        description: errorMessageOf(error, "Please try again."),
      });
    },
  });

  const releaseReservationMutation = useMutation({
    mutationFn: releaseTableReservation,
    onSuccess: (updated) => {
      syncFloors();
      toast.info(`Released reservation hold on Table ${updated.label}.`);
    },
    onError: (error) => {
      toast.error("Could not release reservation", {
        description: errorMessageOf(error, "Please try again."),
      });
    },
  });

  const splitModeMutation = useMutation({
    mutationFn: ({ id, splitMode }: { id: string; splitMode: SplitMode }) =>
      updateTableSplitMode(id, splitMode),
    onSuccess: () => {
      syncFloors();
      toast.success("Split mode saved.");
    },
    onError: (error) => {
      toast.error("Could not update split mode", {
        description: errorMessageOf(error, "Please try again."),
      });
    },
  });

  const forceCloseMutation = useMutation({
    mutationFn: forceCloseTableSession,
    onSuccess: (updated) => {
      syncFloors();
      setForceCloseTarget(null);
      toast.success(`Session for Table ${updated.label} force-closed. The table is now being cleaned.`);
    },
    onError: (error) => {
      toast.error("Could not force close session", {
        description: errorMessageOf(error, "Please try again."),
      });
    },
  });

  const markReadyMutation = useMutation({
    mutationFn: markTableReady,
    onSuccess: (updated) => {
      syncFloors();
      toast.success(`Table ${updated.label} is ready for guests.`);
    },
    onError: (error) => {
      toast.error("Could not mark the table ready", {
        description: errorMessageOf(error, "Please try again."),
      });
    },
  });

  const unpairScreenMutation = useMutation({
    mutationFn: unpairTableScreen,
    onSuccess: (updated) => {
      syncFloors();
      setUnpairTarget(null);
      toast.success(`Unpaired the screen on Table ${updated.label}.`, {
        description: "That tablet now shows its setup screen until staff pair it again.",
      });
    },
    onError: (error) => {
      toast.error("Could not unpair screen", {
        description: errorMessageOf(error, "Please try again."),
      });
    },
  });

  const seedMutation = useMutation({
    mutationFn: seedFloorTables,
    onSuccess: (result) => {
      syncFloors();
      if (result.seeded) {
        toast.success(`Loaded ${result.count} starter tables into the database.`);
      } else {
        toast.info("Database already has tables.");
      }
    },
    onError: (error) => {
      toast.error("Could not load starter tables", {
        description: errorMessageOf(error, "Please try again."),
      });
    },
  });

  const clearAllFilters = () => {
    setStatusFilter(null);
    setSearchQuery("");
    setHallFilter("all");
  };

  const handleToggleStatusFilter = (status: TableStatus) => {
    setStatusFilter((current) => (current === status ? null : status));
  };

  const handleOpenAddModal = () => {
    setEditingTable(null);
    setFormOpen(true);
  };

  const handleOpenEditModal = (table: FloorTable) => {
    setEditingTable(table);
    setFormOpen(true);
  };

  const handleSaveTable = (values: TableFormValues) => {
    if (editingTable) {
      updateMutation.mutate({ id: editingTable.id, values });
    } else {
      createMutation.mutate(values);
    }
  };

  const handleRequestDeleteTable = (table: FloorTable) => {
    if (table.session) {
      toast.error(`Cannot delete Table ${table.label}`, {
        description: "Force-close the active dining session before deleting this table.",
      });
      return;
    }
    setDeleteTarget(table);
  };

  const handleNotificationClick = (notification: FloorNotification) => {
    setReadAlertIds((prev) => (prev.includes(notification.id) ? prev : [...prev, notification.id]));
    const exists = tables.some((table) => table.id === notification.tableId);
    if (exists) {
      setSelectedTableId(notification.tableId);
    } else {
      toast.info("This table was removed from the floor.");
    }
    setNotificationsOpen(false);
  };

  const handleMarkAllNotificationsRead = () => {
    setReadAlertIds(notifications.map((item) => item.id));
  };

  const showWalkIn = hallFilter === "all" || hallFilter === "walk-in";
  const showReservable = hallFilter === "all" || hallFilter === "reservable";
  const anyModalOpen =
    formOpen ||
    Boolean(qrTable) ||
    Boolean(forceCloseTarget) ||
    Boolean(deleteTarget) ||
    Boolean(unpairTarget);

  const kpiCards = [
    {
      label: "Occupied tables",
      value: `${floorMetrics.occupiedCount}/${floorMetrics.activeCount}`,
      detail: `${floorMetrics.activeCount} active tables across both halls`,
      tone: "stat-card-accent",
      meterTone: "bar-primary",
      meterValue: floorMetrics.occupiedCount,
      meterTotal: floorMetrics.activeCount,
      onClick: () => setStatusFilter((prev) => (prev === "seated" ? null : "seated")),
    },
    {
      label: "Free capacity",
      value: `${floorMetrics.freeSeats} Pax`,
      detail: `${floorMetrics.freeCount} open table${floorMetrics.freeCount === 1 ? "" : "s"} ready now`,
      tone: "stat-card-dark",
      meterTone: "bar-dark",
      meterValue: floorMetrics.freeSeats,
      meterTotal: floorMetrics.totalActiveSeats,
      onClick: () => setStatusFilter((prev) => (prev === "free" ? null : "free")),
    },
    {
      label: "In checkout",
      value: formatNumber(floorMetrics.checkoutCount),
      detail:
        floorMetrics.checkoutCount > 0
          ? `${formatLkr(floorMetrics.checkoutDueLkr)} remaining to settle`
          : "No tables currently settling bills",
      tone: "stat-card-lavender",
      meterTone: "bar-primary",
      meterValue: floorMetrics.checkoutCount,
      meterTotal: floorMetrics.activeCount,
      onClick: () => setStatusFilter((prev) => (prev === "in-checkout" ? null : "in-checkout")),
    },
    {
      label: "Live floor total",
      value: formatLkr(floorMetrics.liveRevenueLkr),
      detail: "Combined active round bills across halls",
      tone: "stat-card-accent",
      meterTone: "bar-dark",
      meterValue: floorMetrics.liveRevenueLkr,
      meterTotal: Math.max(floorMetrics.liveRevenueLkr, 1),
      onClick: () => setStatusFilter(null),
    },
  ];

  return (
    <div className="space-y-6 lg:space-y-8">
      {floorsQuery.isError ? (
        <div className="alert alert-error" role="alert">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-extrabold">Could not load live floor data from the backend.</p>
              <p className="mt-1 text-xs leading-5">
                {errorMessageOf(floorsQuery.error, "Verify the API server is running and try again.")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void floorsQuery.refetch()}
              className="btn btn-dark btn-sm shrink-0"
            >
              Retry now
            </button>
          </div>
        </div>
      ) : null}

      {/* Hero Header */}
      <section className="hero-surface animate-fade-up rounded-[1.75rem] p-6 sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="badge badge-on-dark-muted">Live floor operations · MongoDB</span>
              <button
                type="button"
                onClick={() => setIsLive((prev) => !prev)}
                aria-pressed={isLive}
                className="badge badge-on-dark hover:bg-inverse-12 transition-colors"
              >
                <span
                  className={cn(
                    "status-dot",
                    isLive ? "animate-pulse bg-[#f5a623]" : "bg-[#64748b]",
                  )}
                />
                <span>{isLive ? "Live sync (5s)" : "Auto-sync paused"}</span>
              </button>
            </div>

            <div className="mt-5 flex items-center gap-3.5">
              <span className="bg-inverse-12 border-inverse-20 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border text-inverse">
                <ActivityIcon className="h-6 w-6" />
              </span>
              <div>
                <h2 className="text-inverse text-2xl font-extrabold tracking-tight sm:text-3xl">
                  Hall A &amp; Hall B Live Status
                </h2>
                <p className="text-inverse-70 mt-1 text-xs leading-5 sm:text-sm">
                  Persisted table layouts, live customer QR sessions, carts, and checkout status across both halls.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 self-start lg:self-center">
            {tables.length === 0 && !floorsQuery.isLoading ? (
              <button
                type="button"
                onClick={() => seedMutation.mutate()}
                disabled={seedMutation.isPending}
                className="btn btn-on-dark-outline"
              >
                {seedMutation.isPending ? "Loading..." : "Load Starter Layout"}
              </button>
            ) : null}

            <div className="relative" ref={notificationsRef}>
              <button
                type="button"
                onClick={() => setNotificationsOpen((prev) => !prev)}
                aria-expanded={notificationsOpen}
                aria-label={`Floor notifications (${unreadCount} unread)`}
                className="btn btn-on-dark-outline relative"
              >
                <BellIcon className="h-4 w-4" />
                <span>Alerts</span>
                {unreadCount > 0 ? (
                  <span className="badge badge-accent px-1.5 py-0.5 text-[0.65rem]">{unreadCount}</span>
                ) : null}
              </button>

              {notificationsOpen ? (
                <div className="surface-card absolute right-0 z-30 mt-2 w-80 overflow-hidden shadow-2xl">
                  <div className="flex items-center justify-between border-b border-lavender px-4 py-3">
                    <p className="text-heading text-xs font-extrabold uppercase tracking-[0.14em]">
                      Floor Alerts
                    </p>
                    {unreadCount > 0 ? (
                      <button
                        type="button"
                        onClick={handleMarkAllNotificationsRead}
                        className="text-secondary text-xs font-bold hover:text-heading"
                      >
                        Mark all read
                      </button>
                    ) : null}
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-secondary px-4 py-6 text-center text-xs">
                      No active floor alerts right now.
                    </p>
                  ) : (
                    <ul className="max-h-72 divide-y divide-lavender overflow-y-auto">
                      {notifications.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => handleNotificationClick(item)}
                            className={cn(
                              "w-full px-4 py-3 text-left transition-colors hover:bg-app",
                              !item.read && "bg-lavender-light/50",
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-heading text-xs font-extrabold">{item.title}</p>
                              <span className="text-secondary text-[0.65rem] font-semibold">{item.time}</span>
                            </div>
                            <p className="text-secondary mt-1 text-[0.72rem] leading-4">{item.detail}</p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>

            <button type="button" onClick={handleOpenAddModal} className="btn btn-primary">
              <PlusIcon className="h-4 w-4" />
              <span>Add Table</span>
            </button>
          </div>
        </div>
      </section>

      {/* Live Floor KPI Summary */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Floor summary">
        {kpiCards.map((card, index) => (
          <button
            key={card.label}
            type="button"
            onClick={card.onClick}
            className={cn(
              "stat-card animate-fade-up text-left transition-colors hover:border-strong",
              card.tone,
            )}
            style={{ animationDelay: `${index * 45}ms` }}
          >
            <div className="flex items-start justify-between gap-3">
              <p className="text-secondary text-[0.65rem] font-extrabold uppercase tracking-[0.16em]">
                {card.label}
              </p>
              <span className="badge badge-outline">Live</span>
            </div>
            <p className="text-heading mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
              {floorsQuery.isLoading ? "..." : card.value}
            </p>
            <p className="text-secondary mt-1.5 text-xs leading-5">{card.detail}</p>
            <StatMeter value={card.meterValue} total={card.meterTotal} tone={card.meterTone} />
          </button>
        ))}
      </section>

      {/* Search, Hall Filter & Status Legend Bar */}
      <section
        aria-label="Search, hall filter, and status legend"
        className="surface-card animate-fade-up space-y-4 p-4 sm:p-5"
      >
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="relative w-full xl:max-w-sm">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-secondary" />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search by table ID, host name, or PIN..."
              aria-label="Search tables"
              className="field pl-10"
            />
          </div>

          <div className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl border border-lavender bg-app p-1.5">
            <button
              type="button"
              onClick={() => setHallFilter("all")}
              className={cn("btn btn-sm", hallFilter === "all" ? "btn-dark" : "btn-ghost")}
            >
              <GridIcon className="h-3.5 w-3.5" />
              <span>All Halls ({tables.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setHallFilter("walk-in")}
              className={cn("btn btn-sm", hallFilter === "walk-in" ? "btn-dark" : "btn-ghost")}
            >
              <WalkInIcon className="h-3.5 w-3.5" />
              <span>Hall A – Walk-In ({walkInAll.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setHallFilter("reservable")}
              className={cn("btn btn-sm", hallFilter === "reservable" ? "btn-dark" : "btn-ghost")}
            >
              <CalendarIcon className="h-3.5 w-3.5" />
              <span>Hall B – Reservable ({reservableAll.length})</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-lavender pt-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-secondary mr-1 text-[0.65rem] font-extrabold uppercase tracking-[0.16em]">
              Filter status:
            </span>
            {TABLE_STATUS_ORDER.map((status) => {
              const config = TABLE_STATUS_CONFIG[status];
              const isSelected = statusFilter === status;
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => handleToggleStatusFilter(status)}
                  aria-pressed={isSelected}
                  className={cn(
                    "badge transition-all",
                    config.badgeClass,
                    isSelected ? "ring-2 ring-[#f5a623] ring-offset-2" : "opacity-90 hover:opacity-100",
                  )}
                >
                  <span className={cn("status-dot", config.dotClass)} />
                  <span>
                    {config.legendLabel} ({statusCounts[status]})
                  </span>
                </button>
              );
            })}
          </div>

          {hasActiveFilters || hallFilter !== "all" ? (
            <button type="button" onClick={clearAllFilters} className="btn btn-ghost btn-sm">
              Reset filters
            </button>
          ) : (
            <span className="text-secondary text-xs">Click any table card to inspect session &amp; cart.</span>
          )}
        </div>
      </section>

      {/* Two-Column Hall Grid */}
      <section
        aria-label="Hall floor grids"
        className={cn(
          "grid gap-6",
          showWalkIn && showReservable ? "grid-cols-1 xl:grid-cols-2" : "grid-cols-1",
        )}
      >
        {showWalkIn ? (
          <HallSection
            hallType="walk-in"
            tables={walkInFiltered}
            totalInHall={walkInAll.length}
            isLoading={floorsQuery.isLoading}
            selectedTableId={selectedTableId}
            hasActiveFilters={hasActiveFilters}
            onClearFilters={clearAllFilters}
            onSelectTable={(table) => setSelectedTableId(table.id)}
            onViewQr={(table) => setQrTableId(table.id)}
            onEditTable={handleOpenEditModal}
            onUnpairScreen={(table) => setUnpairTarget(table)}
          />
        ) : null}

        {showReservable ? (
          <HallSection
            hallType="reservable"
            tables={reservableFiltered}
            totalInHall={reservableAll.length}
            isLoading={floorsQuery.isLoading}
            selectedTableId={selectedTableId}
            hasActiveFilters={hasActiveFilters}
            onClearFilters={clearAllFilters}
            onSelectTable={(table) => setSelectedTableId(table.id)}
            onViewQr={(table) => setQrTableId(table.id)}
            onEditTable={handleOpenEditModal}
            onUnpairScreen={(table) => setUnpairTarget(table)}
          />
        ) : null}
      </section>

      {/* Table Inspector Slide-Over Drawer */}
      <TableInspectorDrawer
        key={selectedTable?.id ?? "closed"}
        table={selectedTable}
        modalOpen={anyModalOpen}
        onClose={() => setSelectedTableId(null)}
        onChangeSplitMode={(tableId, splitMode) =>
          splitModeMutation.mutate({ id: tableId, splitMode })
        }
        onRequestForceClose={(table) => setForceCloseTarget(table)}
        onEditTable={handleOpenEditModal}
        onSeatReservation={(table) => seatReservationMutation.mutate(table.id)}
        onReleaseReservation={(table) => releaseReservationMutation.mutate(table.id)}
        onMarkReady={(table) => markReadyMutation.mutate(table.id)}
        onStartWalkIn={(table, hostName, partySize) =>
          walkInMutation.mutate({ id: table.id, hostName, partySize })
        }
        onToggleActive={(table, nextActive) =>
          updateMutation.mutate({
            id: table.id,
            values: {
              label: table.label,
              hallType: table.hallType,
              capacity: table.capacity,
              isActive: nextActive,
            },
          })
        }
        onRequestDeleteTable={handleRequestDeleteTable}
      />

      {/* Add / Edit Table Modal */}
      <TableFormModal
        open={formOpen}
        editingTable={editingTable}
        existingLabels={existingLabels}
        onClose={() => {
          setFormOpen(false);
          setEditingTable(null);
        }}
        onSubmit={handleSaveTable}
        onRequestDelete={handleRequestDeleteTable}
      />

      {/* View QR Modal */}
      <TableQrModal table={qrTable} onClose={() => setQrTableId(null)} />

      {/* Force Close Session Confirmation */}
      <ConfirmDialog
        open={Boolean(forceCloseTarget)}
        title={`Force close Table ${forceCloseTarget?.label ?? ""}?`}
        message="This immediately closes the active visit, clears the live cart, and starts 15 minutes of cleaning. Use this only if guests left without ending their session."
        confirmLabel="Force Close Session"
        tone="danger"
        pending={forceCloseMutation.isPending}
        onConfirm={() => {
          if (forceCloseTarget) forceCloseMutation.mutate(forceCloseTarget.id);
        }}
        onClose={() => setForceCloseTarget(null)}
      />

      {/* Unpair Table Screen Confirmation */}
      <ConfirmDialog
        open={Boolean(unpairTarget)}
        title={`Unpair the screen on Table ${unpairTarget?.label ?? ""}?`}
        message={`The tablet on Table ${unpairTarget?.label ?? ""} stops showing the table and returns to its setup screen within a few seconds. A staff member must sign in on it to pair it again. Sessions and orders are not affected.`}
        confirmLabel="Unpair Screen"
        tone="danger"
        pending={unpairScreenMutation.isPending}
        onConfirm={() => {
          if (unpairTarget) unpairScreenMutation.mutate(unpairTarget.id);
        }}
        onClose={() => setUnpairTarget(null)}
      />

      {/* Delete Table Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete Table ${deleteTarget?.label ?? ""}?`}
        message={`This permanently removes Table ${deleteTarget?.label ?? ""} (${deleteTarget ? HALL_LABELS[deleteTarget.hallType].shortName : ""}) and its QR slug from MongoDB.`}
        confirmLabel="Delete Table"
        tone="danger"
        pending={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
