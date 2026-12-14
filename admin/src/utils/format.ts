import type { DecodedAccessClaims } from "../types/auth.ts";

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Invalid date";
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatDateOnly(value: string | null | undefined): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(date);
}

export function formatLongDate(value: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(value);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

export function formatRelativeTime(value: string | null | undefined): string {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Invalid date";

  const diffSeconds = Math.round((date.getTime() - Date.now()) / 1000);
  const formatter = new Intl.RelativeTimeFormat("en-US", { numeric: "auto" });
  const ranges: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ["year", 60 * 60 * 24 * 365],
    ["month", 60 * 60 * 24 * 30],
    ["day", 60 * 60 * 24],
    ["hour", 60 * 60],
    ["minute", 60],
    ["second", 1],
  ];

  for (const [unit, seconds] of ranges) {
    if (Math.abs(diffSeconds) >= seconds || unit === "second") {
      return formatter.format(Math.round(diffSeconds / seconds), unit);
    }
  }

  return "Just now";
}

export function greetingFor(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function firstNameOf(name: string | null | undefined): string {
  if (!name) return "Admin";
  return name.trim().split(/\s+/)[0] ?? "Admin";
}

export function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "AD";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function roleLabel(role: string | null | undefined): string {
  if (!role) return "Unknown";
  if (role === "admin") return "Administrator";
  if (role === "kitchen") return "Kitchen staff";
  if (role === "customer") return "Customer";
  return role;
}

export function decodeJwtClaims(token: string | null): DecodedAccessClaims | null {
  if (!token) return null;
  const segments = token.split(".");
  if (segments.length !== 3) return null;
  try {
    const base64 = segments[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const payload: unknown = JSON.parse(atob(padded));
    if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return null;
    return payload as DecodedAccessClaims;
  } catch {
    return null;
  }
}

const errorMessages: Record<string, string> = {
  INVALID_CREDENTIALS: "The email or password does not match an active account.",
  AUTHENTICATION_REQUIRED: "Your session has expired. Please sign in again.",
  FORBIDDEN: "This portal is restricted to administrator accounts.",
  ORIGIN_NOT_ALLOWED: "The request origin was rejected by the server. Check APP_ORIGIN and try again.",
  EMAIL_IN_USE: "An account with this email address already exists.",
  USER_NOT_FOUND: "The account record could not be found. Refresh the page and try again.",
  CANNOT_DEMOTE_SELF: "You cannot remove your own admin role while signed in.",
  CANNOT_DISABLE_SELF: "You cannot disable your own active admin account.",
  INVALID_INPUT: "Please check the highlighted form fields and try again.",
  INVALID_ID: "The account identifier is not valid. Refresh the page and try again.",
  TOO_MANY_REQUESTS: "Too many attempts. Please wait a few minutes before trying again.",
  NOT_FOUND: "The requested resource could not be found.",
  CATEGORY_SLUG_IN_USE: "A menu category with this URL slug already exists.",
  CATEGORY_NOT_FOUND: "The menu category could not be found. Refresh and try again.",
  CATEGORY_HAS_ITEMS: "Move or delete all dishes in this category before deleting it.",
  MENU_ITEM_NOT_FOUND: "The menu item could not be found. Refresh and try again.",
  IMAGE_STORAGE_NOT_CONFIGURED: "Azure image storage is not configured on the server.",
  UNSUPPORTED_IMAGE_TYPE: "Upload a JPG, PNG, WebP, GIF, or AVIF image.",
  IMAGE_TOO_LARGE: "Image must be 5 MB or smaller.",
  IMAGE_REQUIRED: "Select an image file to upload.",
  INVALID_IMAGE_UPLOAD: "The uploaded image could not be processed.",
  TABLE_ALREADY_EXISTS: "A table with that ID or QR slug already exists.",
  TABLE_NOT_FOUND: "That table could not be found. Refreshing the floor.",
  ACTIVE_SESSION_EXISTS: "Close the active dining session before modifying or deleting this table.",
  TABLE_NOT_ACTIVE: "Activate this table before starting a dining session.",
  RESERVATION_NOT_FOUND: "No upcoming reservation was found for this table.",
  INTERNAL_ERROR: "The server ran into an unexpected problem. Please try again.",
};

export function formatLkr(amount: number): string {
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return `LKR ${formatted}`;
}

export function describeApiError(code: string, fallback = "An unexpected error occurred. Please try again."): string {
  return Object.hasOwn(errorMessages, code) ? errorMessages[code] : fallback;
}
