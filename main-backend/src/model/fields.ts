import { Schema, type Types } from 'mongoose';

export type Id = string | Types.ObjectId;

export const ref = <Required extends boolean = true>(model: string, required?: Required) => ({
  type: Schema.Types.ObjectId,
  ref: model,
  required: (required ?? true) as Required,
} as const);

export const integer = (min: number, max = Number.MAX_SAFE_INTEGER) => ({
  type: Number,
  required: true,
  min,
  max,
  validate: { validator: Number.isSafeInteger, message: 'Must be a safe integer' },
} as const);

export const text = (max: number) => ({ type: String, required: true, trim: true, maxlength: max } as const);
export const digest = { type: String, match: /^[a-f0-9]{64}$/, select: false } as const;
export const options = { timestamps: true, optimisticConcurrency: true } as const;
export const embedded = { _id: false } as const;
export const orderTypes = ['dine-in', 'takeaway'] as const;
export const orderStatuses = ['received', 'preparing', 'ready', 'completed'] as const;
export type OrderStatus = (typeof orderStatuses)[number];
export const currency = { type: String, required: true, uppercase: true, match: /^[A-Z]{3}$/ } as const;

export const weeklyWindow = new Schema({
  weekday: integer(0, 6),
  startMinute: integer(0, 1439),
  endMinute: { ...integer(1, 1440), validate: [
    integer(1).validate,
    { validator(this: { startMinute: number }, value: number) { return value > this.startMinute; }, message: 'End must follow start' },
  ] },
}, embedded);
