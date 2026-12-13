import { describe, expect, it } from "vitest";
import {
  emailField,
  nameField,
  optionalPasswordField,
  passwordField,
  passwordStrength,
  phoneField,
  utf8ByteLength,
} from "../../utils/validation.ts";

describe("utf8ByteLength", () => {
  it("counts ASCII characters as one byte each", () => {
    expect(utf8ByteLength("Restora")).toBe(7);
  });

  it("counts multi-byte characters by their UTF-8 encoding size", () => {
    expect(utf8ByteLength("café")).toBe(5);
    expect(utf8ByteLength("🙂")).toBe(4);
  });
});

describe("nameField", () => {
  it("accepts names with letters, spaces, apostrophes, hyphens, and periods", () => {
    expect(nameField.safeParse("Anne-Marie O'Neill Jr.").success).toBe(true);
  });

  it("trims surrounding whitespace before validation", () => {
    const result = nameField.safeParse("  Ada Lovelace  ");
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe("Ada Lovelace");
  });

  it("rejects names shorter than two characters", () => {
    const result = nameField.safeParse("A");
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe("Enter at least 2 characters.");
  });

  it("rejects digits and other disallowed symbols", () => {
    expect(nameField.safeParse("Admin 123").success).toBe(false);
    expect(nameField.safeParse("Ada@Restora").success).toBe(false);
  });

  it("rejects names longer than 100 characters", () => {
    expect(nameField.safeParse("a".repeat(101)).success).toBe(false);
  });
});

describe("emailField", () => {
  it("accepts a valid email address and trims it", () => {
    const result = emailField.safeParse("  manager@restora.test  ");
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe("manager@restora.test");
  });

  it("rejects an empty email address", () => {
    const result = emailField.safeParse("");
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe("Enter an email address.");
  });

  it("rejects malformed email addresses", () => {
    expect(emailField.safeParse("not-an-email").success).toBe(false);
    expect(emailField.safeParse("missing@domain").success).toBe(false);
  });
});

describe("phoneField", () => {
  it("accepts an empty optional phone number", () => {
    expect(phoneField.safeParse("").success).toBe(true);
  });

  it("accepts international phone formatting", () => {
    expect(phoneField.safeParse("+94 77 123 4567").success).toBe(true);
    expect(phoneField.safeParse("(011) 234-5678").success).toBe(true);
  });

  it("rejects letters and too-short phone numbers", () => {
    expect(phoneField.safeParse("call-me").success).toBe(false);
    expect(phoneField.safeParse("123").success).toBe(false);
  });
});

describe("passwordField", () => {
  it("accepts a password with upper case, lower case, a number, and 12+ characters", () => {
    expect(passwordField.safeParse("StrongPass123").success).toBe(true);
  });

  it("rejects passwords shorter than 12 characters", () => {
    const result = passwordField.safeParse("Short1Aa");
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe("Use at least 12 characters.");
  });

  it("requires a lowercase letter", () => {
    expect(passwordField.safeParse("ALLUPPER1234").success).toBe(false);
  });

  it("requires an upper case letter", () => {
    expect(passwordField.safeParse("alllower1234").success).toBe(false);
  });

  it("requires a number", () => {
    expect(passwordField.safeParse("NoNumbersHere").success).toBe(false);
  });

  it("rejects passwords over 72 UTF-8 bytes", () => {
    expect(passwordField.safeParse(`${"a".repeat(71)}A1`).success).toBe(false);
  });
});

describe("optionalPasswordField", () => {
  it("accepts an empty password to keep the current one", () => {
    expect(optionalPasswordField.safeParse("").success).toBe(true);
  });

  it("accepts a valid replacement password", () => {
    expect(optionalPasswordField.safeParse("Replacement123").success).toBe(true);
  });

  it("rejects a weak replacement password", () => {
    expect(optionalPasswordField.safeParse("weak").success).toBe(false);
  });
});

describe("passwordStrength", () => {
  it("reports an empty password as too short with guidance", () => {
    const strength = passwordStrength("");
    expect(strength.score).toBe(0);
    expect(strength.label).toBe("Too short");
    expect(strength.guidance).toContain("Use at least 12 characters");
    expect(strength.guidance).toContain("Mix upper and lower case letters");
    expect(strength.guidance).toContain("Include at least one number");
  });

  it("scores a long mixed-case password with a number as strong", () => {
    const strength = passwordStrength("StrongPass123");
    expect(strength.score).toBe(3);
    expect(strength.label).toBe("Strong");
    expect(strength.guidance).toEqual([]);
  });

  it("awards the top score to a long password that also has a symbol", () => {
    const strength = passwordStrength("StrongPass123!");
    expect(strength.score).toBe(4);
    expect(strength.label).toBe("Very strong");
  });

  it("warns when the password exceeds 72 UTF-8 bytes", () => {
    const strength = passwordStrength(`${"a".repeat(75)}A1`);
    expect(strength.guidance).toContain("Keep it under 72 UTF-8 bytes");
  });
});
