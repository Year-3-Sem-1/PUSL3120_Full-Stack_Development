import { apiRequest } from "./client.ts";

export type CheckoutStatus = "splitting" | "paying" | "paid" | "cancelled";
export type SplitMode = "percentage" | "fixed-amount" | "free-queue";
export type ContributionType = "member-share" | "host-remainder";
export type OrderStatus = "received" | "preparing" | "ready" | "served";

export interface CheckoutAllocation {
  customerId: string;
  name: string;
  percentage: number | null;
  assignedAmountLkr: number;
  isPaid: boolean;
}

export interface CheckoutQueueState {
  turnOrder: Array<{ customerId: string; name: string }>;
  currentTurnIndex: number;
  activeCustomerId: string | null;
  activeCustomerName: string | null;
  turnExpiresAt: string | null;
  isQueueFinished: boolean;
}

export interface CheckoutContribution {
  customerId: string;
  name: string;
  amountLkr: number;
  type: ContributionType;
  paidAt: string;
}

export interface TableCheckout {
  id: string;
  round: number;
  status: CheckoutStatus;
  splitMode: SplitMode;
  totalAmountLkr: number;
  paidAmountLkr: number;
  remainingAmountLkr: number;
  items: Array<{
    menuItemId: string | null;
    name: string;
    unitPriceLkr: number;
    quantity: number;
    lineTotalLkr: number;
  }>;
  allocations: CheckoutAllocation[];
  queueState: CheckoutQueueState | null;
  contributions: CheckoutContribution[];
  order: {
    id: string;
    round: number;
    status: OrderStatus;
    totalAmountLkr: number;
    createdAt: string;
  } | null;
}

export type StartCheckoutPayload =
  | { splitMode: "percentage"; allocations: Array<{ customerId: string; percentage: number }> }
  | { splitMode: "fixed-amount"; allocations: Array<{ customerId: string; assignedAmountLkr: number }> }
  | { splitMode: "free-queue"; participantCustomerIds?: string[]; turnDurationSeconds?: number };

export async function getActiveCheckout(qrToken: string, signal?: AbortSignal): Promise<TableCheckout | null> {
  const data = await apiRequest<{ checkout: TableCheckout | null }>(`/api/qr/${qrToken}/checkout`, { signal });
  return data.checkout;
}

export async function startTableCheckout(qrToken: string, payload: StartCheckoutPayload): Promise<TableCheckout> {
  const data = await apiRequest<{ checkout: TableCheckout }>(`/api/qr/${qrToken}/checkout`, {
    method: "POST",
    body: payload,
  });
  return data.checkout;
}

export async function cancelTableCheckout(qrToken: string): Promise<void> {
  await apiRequest<void>(`/api/qr/${qrToken}/checkout`, { method: "DELETE" });
}

export async function confirmMemberPayment(qrToken: string): Promise<TableCheckout> {
  const data = await apiRequest<{ checkout: TableCheckout }>(`/api/qr/${qrToken}/checkout/pay`, {
    method: "POST",
  });
  return data.checkout;
}

export async function submitQueueTurn(qrToken: string, amountLkr: number): Promise<TableCheckout> {
  const data = await apiRequest<{ checkout: TableCheckout }>(`/api/qr/${qrToken}/checkout/queue-turn`, {
    method: "POST",
    body: { amountLkr },
  });
  return data.checkout;
}

export async function payHostRemainder(qrToken: string): Promise<TableCheckout> {
  const data = await apiRequest<{ checkout: TableCheckout }>(`/api/qr/${qrToken}/checkout/pay-remainder`, {
    method: "POST",
  });
  return data.checkout;
}

export async function restartQueueRound(
  qrToken: string,
  payload: { hostAmountLkr?: number; participantCustomerIds?: string[] },
): Promise<TableCheckout> {
  const data = await apiRequest<{ checkout: TableCheckout }>(`/api/qr/${qrToken}/checkout/queue-restart`, {
    method: "POST",
    body: payload,
  });
  return data.checkout;
}

export async function orderAgain(qrToken: string): Promise<{ currentRound: number }> {
  return apiRequest<{ currentRound: number }>(`/api/qr/${qrToken}/checkout/order-again`, {
    method: "POST",
  });
}
