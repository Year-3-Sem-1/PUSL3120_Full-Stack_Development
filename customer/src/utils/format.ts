import { ApiError } from "../api/client.ts";

export function firstNameOf(name: string | null | undefined): string {
  if (!name) return "there";
  return name.trim().split(/\s+/)[0] ?? "there";
}

export function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "R";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatPrice(amount: number): string {
  return `LKR ${amount.toLocaleString("en-LK", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function formatLongDate(value: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(value);
}

const errorMessages: Record<string, string> = {
  INVALID_CREDENTIALS: "The email or password does not match an active account.",
  AUTHENTICATION_REQUIRED: "Your session has expired. Please sign in again.",
  FORBIDDEN: "This site is for customer accounts only.",
  ORIGIN_NOT_ALLOWED: "The request origin was rejected by the server. Please reload the Restora site and try again.",
  EMAIL_IN_USE: "An account with this email address already exists. Try logging in instead.",
  EMAIL_NOT_VERIFIED: "Verify your email address before signing in. Enter the 6-digit code we emailed you.",
  EMAIL_ALREADY_VERIFIED: "This email address is already verified. You can sign in now.",
  EMAIL_DELIVERY_FAILED: "We could not send the verification email. Please try again in a moment.",
  INVALID_OTP: "That verification code is not correct. Check the code and try again.",
  OTP_EXPIRED: "That verification code has expired. Request a new code and try again.",
  OTP_ATTEMPTS_EXCEEDED: "Too many incorrect codes. Request a new code and try again.",
  OTP_RESEND_TOO_SOON: "Please wait a minute before requesting another code.",
  INVALID_INPUT: "Please check the highlighted fields and try again.",
  BOOKING_TIME_PASSED: "That time has just passed. Please choose a later one.",
  TABLE_ALREADY_BOOKED: "Someone else just took that table. Please choose another one.",
  BOOKING_NOT_CHANGEABLE: "This booking can no longer be changed. It has started or was cancelled.",
  NO_BOOKING_HERE: "You have no booking for this table right now. Check the table and time in My reservations.",
  CHECK_IN_TOO_EARLY: "You are a little early. You can check in from 15 minutes before your booking.",
  BOOKING_MISSED: "Your booking was released because nobody checked in on time. Please ask our staff.",
  TABLE_OCCUPIED: "The guests before you are still at this table. Please ask our staff.",
  TABLE_NOT_ACTIVE: "This table is out of service. Please ask our staff.",
  SESSION_ALREADY_STARTED: "Someone has just started at this table. You can join them instead.",
  NO_SESSION_HERE: "Nobody is seated at this table right now. Scan the QR code again.",
  HOST_ONLY: "Only the person who started this table can do that.",
  EXTEND_TOO_EARLY: "You can ask for more time from 15 minutes before the end.",
  BOOKED_NEXT: "Someone else has booked this table after you, so it can't be extended.",
  CLOSING_SOON: "We close soon, so the table can't be extended.",
  SESSION_NOT_SHARED: "The guest at this table is ordering alone, so nobody can join.",
  SESSION_FULL: "Everyone in this group has already joined. Ask the host how many people they chose.",
  WRONG_PIN: "That PIN is not correct. Ask the host to read it out again.",
  WRONG_START_CODE: "That code is not correct. Check the table's screen and try again.",
  START_CODE_EXPIRED: "That code ran out. Ask for a new one below.",
  PARTY_TOO_LARGE: "This table does not have that many seats.",
  TABLE_FOR_RESERVATIONS: "This table is for reservations only. Please choose another table.",
  QR_EXPIRED: "This QR code has expired. Scan the one on the table's screen now.",
  HOLD_EXPIRED: "Your 10 minutes ran out, so the table was released. Please choose again.",
  NOT_IN_TABLE_SESSION: "You are not part of this table's active session. Join with the host's PIN first.",
  CART_IN_CHECKOUT: "The cart is locked for checkout and can't be edited right now.",
  MENU_ITEM_NOT_FOUND: "That dish is no longer on the menu.",
  MENU_ITEM_UNAVAILABLE: "That dish is currently unavailable.",
  CART_ITEM_NOT_FOUND: "That item was already removed from the cart.",
  MAX_ITEM_QUANTITY: "You can order at most 50 of the same dish in one round.",
  EMPTY_CART: "Add at least one dish to the cart before starting checkout.",
  INVALID_SPLIT_ALLOCATIONS: "Every guest at the table must be included in the split.",
  SPLIT_PERCENTAGE_MUST_EQUAL_100: "The percentages must add up to exactly 100%.",
  SPLIT_AMOUNT_MUST_EQUAL_TOTAL: "The assigned amounts must add up to the exact bill total.",
  NO_ACTIVE_CHECKOUT: "There is no active checkout right now.",
  CHECKOUT_ALREADY_HAS_PAYMENTS: "You can't unlock the cart after someone has already paid.",
  ALREADY_PAID: "Your share has already been paid.",
  NOT_YOUR_TURN: "It is not your turn right now.",
  AMOUNT_EXCEEDS_REMAINING: "That amount is more than the remaining balance.",
  QUEUE_STILL_RUNNING: "Wait until everyone's turn in the queue has finished.",
  CHECKOUT_NOT_PAID: "Finish paying this round before starting the next one.",
  CHECKOUT_IN_PROGRESS: "Finish or unlock the active checkout before ending your visit.",
  TAKEAWAY_NOT_FOUND: "We could not find that takeaway order link.",
  NOT_IN_TAKEAWAY_SESSION: "You are not part of this takeaway order.",
  TAKEAWAY_ALREADY_PAID: "This takeaway order has already been paid.",
  INVALID_JSON: "The request could not be read. Please try again.",
  BODY_TOO_LARGE: "The request was too large. Please shorten your details and try again.",
  TOO_MANY_REQUESTS: "Too many attempts. Please wait a few minutes and try again.",
  INTERNAL_ERROR: "The server ran into an unexpected problem. Please try again.",
  NETWORK_ERROR: "We could not reach the Restora server. Check your connection and try again.",
};

/** The message for anything a request can throw. */
export function describeError(error: unknown): string {
  return describeApiError(error instanceof ApiError ? error.code : "NETWORK_ERROR");
}

export function describeApiError(code: string, fallback = "Something went wrong. Please try again."): string {
  return Object.hasOwn(errorMessages, code) ? errorMessages[code] : fallback;
}

/** Copies text to clipboard, with an execCommand fallback for non-HTTPS LAN URLs (e.g. http://192.168.x.x). */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea copy below.
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
