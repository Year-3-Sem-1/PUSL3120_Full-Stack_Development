import type { ScannedTable, TableSession } from "../api/qr.ts";
import { formatLocalTime } from "./booking.ts";
import { firstNameOf } from "./format.ts";

const qrTokenPattern = /^[A-Za-z0-9_-]{43}$/;

export function isQrToken(code: string): boolean {
  return qrTokenPattern.test(code);
}

export function sessionMessage(
  tableType: ScannedTable["tableType"],
  { partySize, endsAt, isHost, participants }: Pick<TableSession, "partySize" | "endsAt" | "isHost" | "participants">,
): string {
  if (!isHost) return `You have joined ${firstNameOf(participants.find((person) => person.isHost)?.name)}'s table.`;
  if (tableType === "reservable") {
    return `You are checked in. The table is yours until ${formatLocalTime(endsAt)}.`;
  }
  return partySize === 1 ? "You have started ordering for yourself." : `You have started a group of ${partySize}.`;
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