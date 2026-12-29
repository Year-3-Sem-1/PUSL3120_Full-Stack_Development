export type HallType = "walk-in" | "reservable";

export type TableStatus = "free" | "seated" | "in-checkout" | "cleaning" | "reserved-soon" | "inactive";

export type VisitType = "walk-in" | "reservation";

export type SplitMode = "free-queue" | "percentage" | "fixed-amount";

export type HallFilter = "all" | HallType;

export interface GroupMember {
  id: string;
  name: string;
  isHost: boolean;
}

export interface CartLineItem {
  id: string;
  name: string;
  quantity: number;
  unitPriceLkr: number;
}

export interface ActiveSession {
  visitId: string;
  joinPin: string;
  visitType: VisitType;
  hostName: string;
  groupMembers: GroupMember[];
  currentRound: number;
  items: CartLineItem[];
  splitMode: SplitMode;
  paidLkr: number;
}

export interface UpcomingReservation {
  hostName: string;
  partySize: number;
  time: string;
  joinPin: string;
}

export interface FloorTable {
  id: string;
  label: string;
  hallType: HallType;
  capacity: number;
  qrCodeSlug: string;
  isActive: boolean;
  status: TableStatus;
  session: ActiveSession | null;
  upcomingReservation: UpcomingReservation | null;
  /** ISO timestamp of when cleaning ends, or null if the table isn't being cleaned. */
  cleaningUntil?: string | null;
  /** The table-display tablet paired to this table, or null if none. */
  displayDevice?: TableScreen | null;
}

/** ISO timestamps from the API. */
export interface TableScreen {
  pairedAt: string;
  lastSeenAt: string;
}

export type TableScreenStatus = "online" | "offline" | "none";

export interface FloorNotification {
  id: string;
  title: string;
  detail: string;
  time: string;
  tableId: string;
  read: boolean;
}
