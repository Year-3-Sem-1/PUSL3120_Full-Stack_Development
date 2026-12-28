import { apiRequest } from "./client.ts";

export interface ScannedTable {
  label: string;
  hall: string;
  tableType: "walk-in" | "reservable";
  capacity: number;
  state: "available" | "occupied" | "cleaning" | "inactive";
}

export async function getScannedTable(qrToken: string, signal?: AbortSignal): Promise<ScannedTable> {
  const data = await apiRequest<{ table: ScannedTable }>(`/api/qr/${qrToken}`, { auth: false, signal });
  return data.table;
}