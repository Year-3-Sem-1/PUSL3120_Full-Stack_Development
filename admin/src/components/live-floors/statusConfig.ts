import type {
  ActiveSession,
  FloorTable,
  HallType,
  SplitMode,
  TableScreenStatus,
  TableStatus,
} from "../../types/liveFloors.ts";

export interface TableStatusStyle {
  label: string;
  legendLabel: string;
  badgeClass: string;
  dotClass: string;
  accentBarClass: string;
}

export const TABLE_STATUS_CONFIG: Record<TableStatus, TableStatusStyle> = {
  free: {
    label: "Free",
    legendLabel: "Free",
    badgeClass: "badge-success",
    dotClass: "status-dot-success",
    accentBarClass: "bg-lavender",
  },
  seated: {
    label: "Seated",
    legendLabel: "Seated / Ordering",
    badgeClass: "badge-dark",
    dotClass: "status-dot-warning",
    accentBarClass: "bg-dark",
  },
  "in-checkout": {
    label: "In Checkout",
    legendLabel: "In Checkout",
    badgeClass: "badge-accent",
    dotClass: "bg-surface",
    accentBarClass: "bg-primary",
  },
  cleaning: {
    label: "Cleaning",
    legendLabel: "Cleaning",
    badgeClass: "badge-neutral",
    dotClass: "status-dot-muted",
    accentBarClass: "bg-lavender",
  },
  "reserved-soon": {
    label: "Reserved Soon",
    legendLabel: "Reserved Soon",
    badgeClass: "badge-warning",
    dotClass: "status-dot-warning",
    accentBarClass: "bg-primary-soft",
  },
  inactive: {
    label: "Inactive",
    legendLabel: "Inactive",
    badgeClass: "badge-outline",
    dotClass: "status-dot-muted",
    accentBarClass: "bg-lavender-light",
  },
};

export const TABLE_STATUS_ORDER: TableStatus[] = [
  "free",
  "seated",
  "in-checkout",
  "cleaning",
  "reserved-soon",
  "inactive",
];

export const HALL_LABELS: Record<HallType, { name: string; shortName: string; caption: string }> = {
  "walk-in": {
    name: "Hall A – Walk-In",
    shortName: "Hall A",
    caption: "Instant tabletop QR seating",
  },
  reservable: {
    name: "Hall B – Reservable",
    shortName: "Hall B",
    caption: "Scheduled guest bookings",
  },
};

export const SPLIT_MODE_LABELS: Record<SplitMode, string> = {
  "free-queue": "Free Queue",
  percentage: "Percentage",
  "fixed-amount": "Fixed Amount",
};

export function formatLkr(amount: number): string {
  return `LKR ${new Intl.NumberFormat("en-US").format(amount)}`;
}

export function getSessionTotalLkr(session: ActiveSession | null): number {
  if (!session) return 0;
  return session.items.reduce((sum, item) => sum + item.quantity * item.unitPriceLkr, 0);
}

export function getSessionRemainingLkr(session: ActiveSession | null): number {
  if (!session) return 0;
  return Math.max(0, getSessionTotalLkr(session) - session.paidLkr);
}

// A paired tablet checks in every 5 seconds, and the API records it at most
// every 30 seconds, so no record for over a minute means the screen is off.
export const SCREEN_OFFLINE_AFTER_MS = 75_000;

export function getScreenStatus(table: FloorTable, now: number = Date.now()): TableScreenStatus {
  if (!table.displayDevice) return "none";
  const lastSeen = Date.parse(table.displayDevice.lastSeenAt);
  return Number.isFinite(lastSeen) && now - lastSeen <= SCREEN_OFFLINE_AFTER_MS ? "online" : "offline";
}

export const SCREEN_STATUS_CONFIG: Record<TableScreenStatus, { label: string; badgeClass: string }> = {
  online: { label: "Screen online", badgeClass: "badge-success" },
  offline: { label: "Screen offline", badgeClass: "badge-warning" },
  none: { label: "No screen", badgeClass: "badge-outline" },
};
