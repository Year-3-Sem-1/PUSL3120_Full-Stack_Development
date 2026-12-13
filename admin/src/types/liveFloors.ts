export type HallType = "walk-in" | "reservable";

export type TableStatus = "free" | "seated" | "in-checkout" | "reserved-soon" | "inactive";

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
}

export interface FloorNotification {
  id: string;
  title: string;
  detail: string;
  time: string;
  tableId: string;
  read: boolean;
}
