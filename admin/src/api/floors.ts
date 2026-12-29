import type { FloorTable, HallType, SplitMode } from "../types/liveFloors.ts";
import { apiRequest } from "./client.ts";

export interface FloorTablePayload {
  label: string;
  hallType: HallType;
  capacity: number;
  isActive: boolean;
}

export async function listFloorTables(): Promise<FloorTable[]> {
  const data = await apiRequest<{ tables: FloorTable[] }>("/api/admin/floors");
  return data.tables;
}

export async function seedFloorTables(): Promise<{ seeded: boolean; count: number; tables: FloorTable[] }> {
  return apiRequest<{ seeded: boolean; count: number; tables: FloorTable[] }>("/api/admin/floors/seed", {
    method: "POST",
  });
}

export async function createFloorTable(input: FloorTablePayload): Promise<FloorTable> {
  const data = await apiRequest<{ table: FloorTable }>("/api/admin/tables", {
    method: "POST",
    body: input,
  });
  return data.table;
}

export async function updateFloorTable(
  id: string,
  input: Partial<FloorTablePayload>,
): Promise<FloorTable> {
  const data = await apiRequest<{ table: FloorTable }>(`/api/admin/tables/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: input,
  });
  return data.table;
}

export async function deleteFloorTable(id: string): Promise<{ deletedId: string; label: string }> {
  return apiRequest<{ deletedId: string; label: string }>(`/api/admin/tables/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function startWalkInTableSession(
  id: string,
  input: { hostName: string; partySize: number },
): Promise<FloorTable> {
  const data = await apiRequest<{ table: FloorTable }>(
    `/api/admin/tables/${encodeURIComponent(id)}/walk-in`,
    {
      method: "POST",
      body: input,
    },
  );
  return data.table;
}

export async function seatTableReservation(id: string): Promise<FloorTable> {
  const data = await apiRequest<{ table: FloorTable }>(
    `/api/admin/tables/${encodeURIComponent(id)}/seat-reservation`,
    {
      method: "POST",
    },
  );
  return data.table;
}

export async function releaseTableReservation(id: string): Promise<FloorTable> {
  const data = await apiRequest<{ table: FloorTable }>(
    `/api/admin/tables/${encodeURIComponent(id)}/release-reservation`,
    {
      method: "POST",
    },
  );
  return data.table;
}

export async function updateTableSplitMode(id: string, splitMode: SplitMode): Promise<FloorTable> {
  const data = await apiRequest<{ table: FloorTable }>(
    `/api/admin/tables/${encodeURIComponent(id)}/split-mode`,
    {
      method: "PATCH",
      body: { splitMode },
    },
  );
  return data.table;
}

/** Unpairs the table-display tablet on this table; that tablet returns to its setup screen. */
export async function unpairTableScreen(id: string): Promise<FloorTable> {
  const data = await apiRequest<{ table: FloorTable }>(
    `/api/admin/tables/${encodeURIComponent(id)}/device`,
    {
      method: "DELETE",
    },
  );
  return data.table;
}

/** Ends cleaning early, so the table can be used right away. */
export async function markTableReady(id: string): Promise<FloorTable> {
  const data = await apiRequest<{ table: FloorTable }>(
    `/api/admin/tables/${encodeURIComponent(id)}/mark-ready`,
    {
      method: "POST",
    },
  );
  return data.table;
}

export async function forceCloseTableSession(id: string): Promise<FloorTable> {
  const data = await apiRequest<{ table: FloorTable }>(
    `/api/admin/tables/${encodeURIComponent(id)}/force-close`,
    {
      method: "POST",
    },
  );
  return data.table;
}
