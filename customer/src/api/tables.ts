import { apiRequest } from "./client.ts";

export type TableStatus = "free" | "seated" | "in-checkout" | "reserved-soon" | "inactive";
export type SplitMode = "free-queue" | "percentage" | "fixed-amount";

export interface PublicTableOverview {
  table: {
    id: string;
    label: string;
    hallType: "walk-in" | "reservable";
    hall: string;
    capacity: number;
    qrCodeSlug: string;
    isActive: boolean;
    status: TableStatus;
    hasActiveSession: boolean;
    partyCount: number;
    currentRound: number | null;
    upcomingTime: string | null;
  };
}

export interface CustomerTableSession {
  table: {
    id: string;
    label: string;
    hallType: "walk-in" | "reservable";
    hall: string;
    capacity: number;
    qrCodeSlug: string;
    isActive: boolean;
    status: TableStatus;
  };
  joined: boolean;
  isHost: boolean;
  session: {
    visitId: string;
    joinPin: string;
    visitType: "walk-in" | "reservation";
    hostName: string;
    groupMembers: Array<{ id: string; name: string; isHost: boolean }>;
    currentRound: number;
    items: Array<{ id: string; name: string; quantity: number; unitPriceLkr: number }>;
    splitMode: SplitMode;
    paidLkr: number;
    totalLkr: number;
    remainingLkr: number;
  } | null;
}

export function getPublicTableOverview(slug: string) {
  return apiRequest<PublicTableOverview>(`/api/tables/qr/${encodeURIComponent(slug)}`, {
    auth: false,
  });
}

export function getCustomerTableSession(slug: string) {
  return apiRequest<CustomerTableSession>(`/api/tables/qr/${encodeURIComponent(slug)}/session`);
}

export function startCustomerTableSession(slug: string, partySize: number) {
  return apiRequest<CustomerTableSession>(`/api/tables/qr/${encodeURIComponent(slug)}/start`, {
    method: "POST",
    body: { partySize },
  });
}

export function joinCustomerTableSession(slug: string, joinPin: string) {
  return apiRequest<CustomerTableSession>(`/api/tables/qr/${encodeURIComponent(slug)}/join`, {
    method: "POST",
    body: { joinPin },
  });
}

export function addCustomerCartItem(
  slug: string,
  input: { name: string; unitPriceLkr: number; quantity: number },
) {
  return apiRequest<CustomerTableSession>(`/api/tables/qr/${encodeURIComponent(slug)}/items`, {
    method: "POST",
    body: input,
  });
}

export function startCustomerCheckout(slug: string, splitMode: SplitMode) {
  return apiRequest<CustomerTableSession>(`/api/tables/qr/${encodeURIComponent(slug)}/checkout`, {
    method: "POST",
    body: { splitMode },
  });
}

export function payCustomerCheckout(slug: string, amountLkr: number) {
  return apiRequest<CustomerTableSession>(`/api/tables/qr/${encodeURIComponent(slug)}/pay`, {
    method: "POST",
    body: { amountLkr },
  });
}

export function endCustomerTableSession(slug: string) {
  return apiRequest<CustomerTableSession>(`/api/tables/qr/${encodeURIComponent(slug)}/end`, {
    method: "POST",
  });
}
