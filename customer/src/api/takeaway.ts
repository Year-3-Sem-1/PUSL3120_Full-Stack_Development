import type { TableCart } from "./cart.ts";
import type { OrderStatus } from "./checkout.ts";
import { apiRequest } from "./client.ts";

export interface PublicTakeawayOverview {
  code: string;
  status: "open" | "in-checkout" | "closed";
  hostName: string;
  participantCount: number;
  itemCount: number;
}

export interface TakeawayReceipt {
  id: string;
  pickupCode: string;
  status: OrderStatus;
  totalAmountLkr: number;
  createdAt: string;
  hostName: string;
  items: Array<{
    menuItemId: string | null;
    name: string;
    quantity: number;
    unitPriceLkr: number;
    lineTotalLkr: number;
  }>;
  participantBreakdown: Array<{
    customerId: string;
    name: string;
    isHost: boolean;
    orderedAmountLkr: number;
  }>;
}

export interface TakeawaySessionDetail {
  code: string;
  status: "open" | "in-checkout" | "closed";
  isHost: boolean;
  hostName: string;
  cart: TableCart;
  receipt: TakeawayReceipt | null;
}

export interface ActiveTakeawaySummary {
  code: string;
  isHost: boolean;
  hostName: string;
  participantCount: number;
  itemCount: number;
  totalAmountLkr: number;
  updatedAt: string;
}

export interface MyTakeawaysResponse {
  activeSessions: ActiveTakeawaySummary[];
  orders: TakeawayReceipt[];
}

export async function createTakeawaySession(): Promise<TakeawaySessionDetail> {
  const data = await apiRequest<{ session: TakeawaySessionDetail }>("/api/takeaway", { method: "POST" });
  return data.session;
}

export async function getMyTakeaways(signal?: AbortSignal): Promise<MyTakeawaysResponse> {
  return apiRequest<MyTakeawaysResponse>("/api/takeaway/mine", { signal });
}

export async function getPublicTakeaway(code: string, signal?: AbortSignal): Promise<PublicTakeawayOverview> {
  const data = await apiRequest<{ takeaway: PublicTakeawayOverview }>(`/api/takeaway/${code}`, {
    auth: false,
    signal,
  });
  return data.takeaway;
}

export async function getOrJoinTakeawaySession(code: string, signal?: AbortSignal): Promise<TakeawaySessionDetail> {
  const data = await apiRequest<{ session: TakeawaySessionDetail }>(`/api/takeaway/${code}/session`, { signal });
  return data.session;
}

export async function addTakeawayItem(code: string, menuItemId: string, quantity = 1): Promise<TableCart> {
  const data = await apiRequest<{ cart: TableCart }>(`/api/takeaway/${code}/items`, {
    method: "POST",
    body: { menuItemId, quantity },
  });
  return data.cart;
}

export async function updateTakeawayItem(code: string, itemId: string, quantity: number): Promise<TableCart> {
  const data = await apiRequest<{ cart: TableCart }>(`/api/takeaway/${code}/items/${itemId}`, {
    method: "PATCH",
    body: { quantity },
  });
  return data.cart;
}

export async function removeTakeawayItem(code: string, itemId: string): Promise<TableCart> {
  const data = await apiRequest<{ cart: TableCart }>(`/api/takeaway/${code}/items/${itemId}`, {
    method: "DELETE",
  });
  return data.cart;
}

export async function clearTakeawayCart(code: string): Promise<TableCart> {
  const data = await apiRequest<{ cart: TableCart }>(`/api/takeaway/${code}/cart`, {
    method: "DELETE",
  });
  return data.cart;
}

export async function lockTakeawayCart(code: string): Promise<TableCart> {
  const data = await apiRequest<{ cart: TableCart }>(`/api/takeaway/${code}/lock`, {
    method: "POST",
  });
  return data.cart;
}

export async function unlockTakeawayCart(code: string): Promise<TableCart> {
  const data = await apiRequest<{ cart: TableCart }>(`/api/takeaway/${code}/lock`, {
    method: "DELETE",
  });
  return data.cart;
}

export async function payTakeawayOrder(code: string): Promise<TakeawayReceipt> {
  const data = await apiRequest<{ receipt: TakeawayReceipt }>(`/api/takeaway/${code}/pay`, {
    method: "POST",
  });
  return data.receipt;
}

export async function deleteTakeawaySession(code: string): Promise<void> {
  await apiRequest<void>(`/api/takeaway/${code}`, { method: "DELETE" });
}

export async function deleteTakeawayReceipt(orderId: string): Promise<void> {
  await apiRequest<void>(`/api/takeaway/orders/${orderId}`, { method: "DELETE" });
}
