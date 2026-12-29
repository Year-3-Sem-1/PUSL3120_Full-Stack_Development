import { z } from "zod";

const namePattern = /^[\p{L}\p{M}.'\- ]+$/u;
const phonePattern = /^\+?[0-9\s().-]{7,30}$/;
const hasLower = /[a-z]/;
const hasUpper = /[A-Z]/;
const hasNumber = /[0-9]/;
const hasSymbol = /[^A-Za-z0-9]/;

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export const nameField = z
  .string()
  .trim()
  .min(2, "Enter at least 2 characters.")
  .max(100, "Use 100 characters or fewer.")
  .regex(namePattern, "Use letters, spaces, apostrophes, hyphens, or periods only.");

export const emailField = z
  .string()
  .trim()
  .min(1, "Enter your email address.")
  .max(254, "Use 254 characters or fewer.")
  .email("Enter a valid email address, for example name@restora.test.");

export const phoneField = z
  .string()
  .trim()
  .max(30, "Use 30 characters or fewer.")
  .refine(
    (value) => value.length === 0 || phonePattern.test(value),
    "Enter a valid phone number, for example +94 77 123 4567.",
  );

export const passwordField = z
  .string()
  .min(12, "Use at least 12 characters.")
  .refine((value) => utf8ByteLength(value) <= 72, "Use 72 UTF-8 bytes or fewer.")
  .refine((value) => hasLower.test(value), "Add at least one lowercase letter.")
  .refine((value) => hasUpper.test(value), "Add at least one uppercase letter.")
  .refine((value) => hasNumber.test(value), "Add at least one number.");

export const loginPasswordField = z
  .string()
  .min(1, "Enter your password.")
  .refine((value) => utf8ByteLength(value) <= 72, "Use 72 UTF-8 bytes or fewer.");

export const otpField = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Enter the 6-digit code from your email.");

export const startCodeField = z
  .string()
  .trim()
  .regex(/^\d{4}$/, "Enter the 4-digit code from the table's screen.");

export const joinPinField = z
  .string()
  .trim()
  .regex(/^\d{4}$/, "Enter the 4-digit PIN from the host's phone.");

export interface PasswordStrength {
  score: number;
  label: string;
  guidance: string[];
}

export function passwordStrength(value: string): PasswordStrength {
  const checks = [
    value.length >= 12 && utf8ByteLength(value) <= 72,
    hasLower.test(value) && hasUpper.test(value),
    hasNumber.test(value),
    hasSymbol.test(value) && value.length >= 14,
  ];
  const score = value.length === 0 ? 0 : checks.filter(Boolean).length;
  const labels = ["Too short", "Weak", "Fair", "Strong", "Very strong"];

  const guidance: string[] = [];
  if (value.length < 12) guidance.push("Use at least 12 characters");
  if (!hasLower.test(value) || !hasUpper.test(value)) guidance.push("Mix upper and lower case letters");
  if (!hasNumber.test(value)) guidance.push("Include at least one number");
  if (utf8ByteLength(value) > 72) guidance.push("Keep it under 72 UTF-8 bytes");

  return { score, label: labels[score], guidance };
}
