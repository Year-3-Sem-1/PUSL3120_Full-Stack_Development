// API calls for the table display. Two kinds of credentials are used here and
// they are deliberately kept apart:
//  - a staff access token, held in memory only while a staff member pairs the
//    tablet (the `qr` auth client), then discarded and logged out;
//  - the device token, which proves "this is the screen at table X" and is the
//    only credential the tablet keeps afterwards.

export type TableType = "walk-in" | "reservable";
export type TableState = "inactive" | "occupied" | "cleaning" | "available";

export interface StaffUser {
  id: string;
  name: string;
  role: string;
}

export interface PairableTable {
  id: string;
  label: string;
  hall: string;
  tableType: TableType;
  capacity: number;
  paired: boolean;
  pairedAt: string | null;
}

export interface DeviceTable {
  id: string;
  label: string;
  hall: string;
  tableType: TableType;
  capacity: number;
  isActive: boolean;
  state: TableState;
  qrToken: string | null;
  cleaningUntil: string | null;
  /** Typed on the phone to start a dine-in session. */
  startCode: { code: string; expiresAt: string } | null;
}

export interface TableReservation {
  startsAt: string;
  timezone: string;
}

export interface DeviceStatus {
  table: DeviceTable;
  /** Today's current or next booking. */
  reservation: TableReservation | null;
  pairedAt: string;
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string) {
    super(code);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

// Selects the `qr` refresh cookie so this app never touches the admin,
// kitchen or customer app's cookie in the same browser.
const qrClientHeaders = { "X-Restora-Client": "qr" } as const;

async function request<T>(path: string, init: RequestInit & { headers?: Record<string, string> } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { credentials: "include", ...init });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR");
  }
  if (!response.ok) {
    let code = `HTTP_${response.status}`;
    try {
      const body = (await response.json()) as { error?: unknown };
      if (typeof body.error === "string") code = body.error;
    } catch {
      // Non-JSON error body; keep the HTTP status code.
    }
    throw new ApiError(response.status, code);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

const jsonHeaders = { "Content-Type": "application/json" } as const;

export async function staffLogin(email: string, password: string) {
  return request<{ user: StaffUser; accessToken: string }>("/api/auth/qr/login", {
    method: "POST",
    headers: { ...qrClientHeaders, ...jsonHeaders },
    body: JSON.stringify({ email, password }),
  });
}

/** Ends the staff session on this tablet. Never throws: pairing must not fail because of it. */
export async function staffLogout() {
  try {
    await request<void>("/api/auth/logout", { method: "POST", headers: qrClientHeaders });
  } catch {
    // The refresh cookie expires on its own; nothing else to do.
  }
}

export async function listTables(accessToken: string) {
  const data = await request<{ tables: PairableTable[] }>("/api/table-display/tables", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return data.tables;
}

export async function pairDevice(accessToken: string, tableId: string, previousDeviceToken?: string) {
  return request<{ deviceToken: string; table: DeviceTable }>("/api/table-display/pair", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, ...jsonHeaders },
    body: JSON.stringify({ tableId, ...(previousDeviceToken ? { previousDeviceToken } : {}) }),
  });
}

export async function getDeviceStatus(deviceToken: string, signal?: AbortSignal) {
  return request<DeviceStatus>("/api/table-display/me", {
    headers: { Authorization: `Device ${deviceToken}` },
    credentials: "omit",
    signal,
  });
}

export function errorMessage(error: unknown): string {
  const code = error instanceof ApiError ? error.code : "UNKNOWN";
  switch (code) {
    case "INVALID_CREDENTIALS":
      return "Email or password is incorrect, or this account is not a staff account.";
    case "INVALID_INPUT":
      return "Please check the details and try again.";
    case "TOO_MANY_REQUESTS":
      return "Too many attempts. Please wait a few minutes and try again.";
    case "TABLE_NOT_ACTIVE":
      return "That table is not in service. Activate it in the admin console first.";
    case "TABLE_NOT_FOUND":
      return "That table no longer exists. Refresh the list and try again.";
    case "ORIGIN_NOT_ALLOWED":
      return "The server does not accept requests from this address. Add it to APP_ORIGINS.";
    case "NETWORK_ERROR":
      return "Cannot reach the Restora server. Check the network connection.";
    default:
      return "Something went wrong. Please try again.";
  }
}
