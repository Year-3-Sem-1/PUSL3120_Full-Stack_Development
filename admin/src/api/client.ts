import type { AuthSessionResponse } from "../types/auth.ts";

export class ApiError extends Error {
  status: number;
  code: string;
  fields?: string[];

  constructor(status: number, code: string, fields?: string[]) {
    super(code);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

let accessToken: string | null = null;
let refreshInFlight: Promise<AuthSessionResponse | null> | null = null;
let sessionInvalidatedHandler: (() => void) | null = null;

// Browsers share cookies across ports on the same host, so the API keeps a
// separate refresh cookie per client. This header selects the admin cookie on
// refresh and logout without exposing any token to JavaScript.
const clientHeaders = { "X-Restora-Client": "admin" } as const;

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function registerSessionInvalidatedHandler(handler: (() => void) | null): void {
  sessionInvalidatedHandler = handler;
}

async function parseJsonSafe(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

async function buildApiError(response: Response): Promise<ApiError> {
  const payload = await parseJsonSafe(response);
  if (typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string") {
    const fields =
      "fields" in payload && Array.isArray(payload.fields)
        ? payload.fields.filter((f): f is string => typeof f === "string")
        : undefined;
    return new ApiError(response.status, payload.error, fields);
  }
  return new ApiError(response.status, `HTTP_${response.status}`);
}

export async function refreshAccessSession(): Promise<AuthSessionResponse | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const response = await fetch("/api/auth/refresh", {
        method: "POST",
        credentials: "include",
        headers: clientHeaders,
      });
      if (!response.ok) {
        setAccessToken(null);
        return null;
      }
      const data = (await response.json()) as AuthSessionResponse;
      // This console is admin-only. Never keep a token for a customer or
      // kitchen account, even if the browser happens to hold its cookie.
      if (data.user.role !== "admin") {
        setAccessToken(null);
        return null;
      }
      setAccessToken(data.accessToken);
      return data;
    } catch {
      setAccessToken(null);
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export interface ApiRequestOptions {
  method?: string;
  body?: unknown;
  auth?: boolean;
  retryOnUnauthorized?: boolean;
  signal?: AbortSignal;
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { method = "GET", body, auth = true, retryOnUnauthorized = true, signal } = options;

  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const headers: Record<string, string> = { ...clientHeaders };
  if (body !== undefined && !isFormData) {
    headers["Content-Type"] = "application/json";
  }
  if (auth && accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const response = await fetch(path, {
    method,
    headers,
    credentials: "include",
    body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
    signal,
  });

  if (response.status === 401 && auth) {
    if (retryOnUnauthorized) {
      const refreshed = await refreshAccessSession();
      if (refreshed?.accessToken) {
        return apiRequest<T>(path, { ...options, retryOnUnauthorized: false });
      }
      sessionInvalidatedHandler?.();
    } else {
      // The retried request still failed authentication (for example the
      // account was disabled between refresh and retry), so end the session.
      sessionInvalidatedHandler?.();
    }
  }

  if (!response.ok) {
    throw await buildApiError(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
