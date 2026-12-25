import type { ScannedTable } from "../api/qr.ts";

const qrTokenPattern = /^[A-Za-z0-9_-]{43}$/;

export function isQrToken(code: string): boolean {
  return qrTokenPattern.test(code);
}

export function tableAction(table: Pick<ScannedTable, "tableType" | "state">): {
  label: string | null;
  message: string;
} {
  if (table.state === "inactive") {
    return { label: null, message: "This table is out of service. Please ask a member of staff." };
  }
  if (table.state === "cleaning") {
    return { label: null, message: "This table is being cleaned. It will be ready soon." };
  }
  if (table.state === "occupied") {
    return { label: "Join this table", message: "Someone is already seated here. Join them to order together." };
  }
  if (table.tableType === "reservable") {
    return { label: "Check in", message: "This table is for reservations. Check in if you have booked it." };
  }
  return { label: "Start ordering", message: "This table is free. Browse the menu and start when you are ready." };
}