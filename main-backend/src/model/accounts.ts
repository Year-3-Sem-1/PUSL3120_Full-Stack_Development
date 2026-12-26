import { model, Schema, type InferSchemaType } from 'mongoose';
import { integer, options, text, weeklyWindow } from './fields.js';

export const staffRoles = ['kitchen', 'admin'] as const;
export type StaffRole = (typeof staffRoles)[number];
export type Role = StaffRole | 'customer';

const emailField = { ...text(254), lowercase: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ } as const;
const phoneField = { type: String, trim: true, maxlength: 30, default: null } as const;
const passwordHashField = { ...text(255), select: false } as const;

const stripPasswordHash = {
  transform(_document: unknown, result: Record<string, unknown>) {
    delete result.passwordHash;
    return result;
  },
};

const userSchema = new Schema(
  {
    name: text(100),
    email: emailField,
    passwordHash: passwordHashField,
    phone: phoneField,
    role: { type: String, enum: staffRoles, required: true },
    disabledAt: { type: Date, default: null },
  },
  options,
);
userSchema.set('toJSON', stripPasswordHash);
userSchema.index({ email: 1 }, { unique: true });

const customerSchema = new Schema(
  {
    name: text(100),
    email: emailField,
    passwordHash: passwordHashField,
    phone: phoneField,
    noShowCount: { ...integer(0), default: 0 },
    disabledAt: { type: Date, default: null },
    emailVerifiedAt: { type: Date, default: null },
    verificationOtpHash: { type: String, match: /^[a-f0-9]{64}$/, select: false, default: null },
    verificationOtpExpiresAt: { type: Date, select: false, default: null },
    verificationOtpAttempts: { type: Number, min: 0, select: false, default: 0 },
    verificationOtpLastSentAt: { type: Date, select: false, default: null },
  },
  options,
);
customerSchema.set('toJSON', stripPasswordHash);
customerSchema.index({ email: 1 }, { unique: true });

const settingsSchema = new Schema(
  {
    _id: { type: String, enum: ['restaurant'], default: 'restaurant' },
    name: text(120),
    timezone: {
      ...text(80),
      validate: {
        validator(value: string) {
          try {
            new Intl.DateTimeFormat('en', { timeZone: value });
            return true;
          } catch {
            return false;
          }
        },
        message: 'Use a valid time zone',
      },
    },
    currency: { type: String, enum: ['LKR'], default: 'LKR', required: true },
    bookingHours: [weeklyWindow],
    defaultVisitMinutes: { ...integer(15, 480), default: 120 },
    minReservationMinutes: { ...integer(15, 480), default: 30 },
    maxReservationMinutes: { ...integer(15, 480), default: 180 },
    noShowWarningMinutes: { ...integer(1, 120), default: 10 },
    noShowCancelMinutes: { ...integer(2, 180), default: 20 },
    freeSplitTurnSeconds: { ...integer(10, 300), default: 30 },
  },
  options,
);
settingsSchema.pre('validate', function () {
  if (this.maxReservationMinutes < this.minReservationMinutes) {
    this.invalidate('maxReservationMinutes', 'Maximum must be at least the minimum');
  }
  if (this.noShowCancelMinutes <= this.noShowWarningMinutes) {
    this.invalidate('noShowCancelMinutes', 'Cancel threshold must be greater than warning threshold');
  }
});

export const User = model('User', userSchema);
export type UserData = InferSchemaType<typeof userSchema>;
export const Customer = model('Customer', customerSchema);
export type CustomerData = InferSchemaType<typeof customerSchema>;
export const RestaurantSettings = model('RestaurantSettings', settingsSchema);
