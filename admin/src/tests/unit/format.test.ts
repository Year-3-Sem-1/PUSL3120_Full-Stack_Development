import { describe, expect, it } from "vitest";
import {
  decodeJwtClaims,
  describeApiError,
  firstNameOf,
  formatDateOnly,
  formatDateTime,
  formatNumber,
  greetingFor,
  initialsFor,
  roleLabel,
} from "../../utils/format.ts";

describe("roleLabel", () => {
  it("maps staff roles to their human-readable labels", () => {
    expect(roleLabel("admin")).toBe("Administrator");
    expect(roleLabel("kitchen")).toBe("Kitchen staff");
    expect(roleLabel("customer")).toBe("Customer");
  });

  it("falls back for unknown or missing roles", () => {
    expect(roleLabel("manager")).toBe("manager");
    expect(roleLabel(null)).toBe("Unknown");
    expect(roleLabel(undefined)).toBe("Unknown");
  });
});

describe("initialsFor", () => {
  it("uses the first and last initials for a full name", () => {
    expect(initialsFor("Ada Lovelace Byron")).toBe("AB");
  });

  it("uses the first two letters for a single name", () => {
    expect(initialsFor("Ada")).toBe("AD");
  });

  it("falls back to AD for a blank name", () => {
    expect(initialsFor("   ")).toBe("AD");
  });
});

describe("firstNameOf", () => {
  it("returns the first word of a name", () => {
    expect(firstNameOf("Ada Lovelace")).toBe("Ada");
  });

  it("falls back to Admin for missing names", () => {
    expect(firstNameOf(null)).toBe("Admin");
    expect(firstNameOf("")).toBe("Admin");
  });
});

describe("describeApiError", () => {
  it("maps known API error codes to administrator-facing copy", () => {
    expect(describeApiError("EMAIL_IN_USE")).toBe("An account with this email address already exists.");
    expect(describeApiError("CANNOT_DISABLE_SELF")).toBe("You cannot disable your own active admin account.");
  });

  it("returns the provided fallback for unmapped codes", () => {
    expect(describeApiError("SOMETHING_NEW", "Fallback copy")).toBe("Fallback copy");
  });

  it("does not resolve inherited object properties", () => {
    expect(describeApiError("toString", "Fallback copy")).toBe("Fallback copy");
  });
});

describe("decodeJwtClaims", () => {
  function tokenFor(payload: unknown): string {
    const encode = (value: unknown) =>
      btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return `${encode({ alg: "HS256", typ: "JWT" })}.${encode(payload)}.signature`;
  }

  it("decodes a base64url JWT payload", () => {
    const token = tokenFor({ sub: "admin-1", sid: "session-1", exp: 1_800_000_000 });
    expect(decodeJwtClaims(token)).toMatchObject({ sub: "admin-1", sid: "session-1", exp: 1_800_000_000 });
  });

  it("returns null when no token is supplied", () => {
    expect(decodeJwtClaims(null)).toBeNull();
    expect(decodeJwtClaims("")).toBeNull();
  });

  it("returns null for tokens without three segments", () => {
    expect(decodeJwtClaims("header.payload")).toBeNull();
  });

  it("returns null when the payload is not valid JSON", () => {
    expect(decodeJwtClaims("header.not-json.signature")).toBeNull();
  });

  it("returns null when the payload is an array", () => {
    expect(decodeJwtClaims(tokenFor(["not", "an", "object"]))).toBeNull();
  });
});

describe("date and number formatting", () => {
  it("formats a date-only value and handles missing or invalid values", () => {
    expect(formatDateOnly("2026-01-02T10:00:00.000Z")).toContain("2026");
    expect(formatDateOnly(null)).toBe("-");
    expect(formatDateOnly("not-a-date")).toBe("-");
  });

  it("formats a date-time value and handles missing or invalid values", () => {
    expect(formatDateTime("2026-01-02T10:00:00.000Z")).toContain("2026");
    expect(formatDateTime(null)).toBe("Never");
    expect(formatDateTime("not-a-date")).toBe("Invalid date");
  });

  it("formats numbers with group separators", () => {
    expect(formatNumber(1234567)).toBe("1,234,567");
  });

  it("greets according to the hour of the day", () => {
    expect(greetingFor(new Date(2026, 0, 2, 8))).toBe("Good morning");
    expect(greetingFor(new Date(2026, 0, 2, 13))).toBe("Good afternoon");
    expect(greetingFor(new Date(2026, 0, 2, 20))).toBe("Good evening");
  });
});
