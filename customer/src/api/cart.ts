import { apiRequest } from "./client.ts";

export type CartStatus = "open" | "in-checkout" | "closed";

export interface CartItemShare {
  customerId: string;
  name: string;
  quantity: number;
  amountLkr: number;
}

export interface CartItem {
  id: string;
  menuItemId: string | null;
  name: string;
  unitPriceLkr: number;
  quantity: number;
  lineTotalLkr: number;
  addedByCustomerId: string | null;
  addedByName: string | null;
  shares: CartItemShare[];
}

export interface CartParticipant {
  customerId: string;
  name: string;
  isHost: boolean;
  orderedAmountLkr: number;
}

export interface TableCart {
  id: string;
  currentRound: number;
  status: CartStatus;
  participants: CartParticipant[];
  items: CartItem[];
  itemCount: number;
  totalAmountLkr: number;
}

export async function getTableCart(qrToken: string, signal?: AbortSignal): Promise<TableCart> {
  const data = await apiRequest<{ cart: TableCart }>(`/api/qr/${qrToken}/cart`, { signal });
  return data.cart;
}

export async function addTableCartItem(qrToken: string, menuItemId: string, quantity = 1): Promise<TableCart> {
  const data = await apiRequest<{ cart: TableCart }>(`/api/qr/${qrToken}/cart/items`, {
    method: "POST",
    body: { menuItemId, quantity },
  });
  return data.cart;
}

export async function updateTableCartItem(qrToken: string, itemId: string, quantity: number): Promise<TableCart> {
  const data = await apiRequest<{ cart: TableCart }>(`/api/qr/${qrToken}/cart/items/${itemId}`, {
    method: "PATCH",
    body: { quantity },
  });
  return data.cart;
}

export async function removeTableCartItem(qrToken: string, itemId: string): Promise<TableCart> {
  const data = await apiRequest<{ cart: TableCart }>(`/api/qr/${qrToken}/cart/items/${itemId}`, {
    method: "DELETE",
  });
  return data.cart;
}

export async function clearTableCart(qrToken: string): Promise<TableCart> {
  const data = await apiRequest<{ cart: TableCart }>(`/api/qr/${qrToken}/cart`, {
    method: "DELETE",
  });
  return data.cart;
}

export async function lockTableCart(qrToken: string): Promise<TableCart> {
  const data = await apiRequest<{ cart: TableCart }>(`/api/qr/${qrToken}/cart/lock`, {
    method: "POST",
  });
  return data.cart;
}

export async function unlockTableCart(qrToken: string): Promise<TableCart> {
  const data = await apiRequest<{ cart: TableCart }>(`/api/qr/${qrToken}/cart/lock`, {
    method: "DELETE",
  });
  return data.cart;
}
