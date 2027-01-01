import { model, Schema, type InferSchemaType } from 'mongoose';
import { options, ref } from './fields.js';

export const checkoutStatuses = ['splitting', 'paying', 'paid', 'cancelled'] as const;
export type CheckoutStatus = (typeof checkoutStatuses)[number];

export const splitModes = ['percentage', 'fixed-amount', 'free-queue'] as const;
export type SplitMode = (typeof splitModes)[number];

export const contributionTypes = ['member-share', 'host-remainder'] as const;
export type ContributionType = (typeof contributionTypes)[number];

const checkoutItemSchema = new Schema(
  {
    menuItemId: { ...ref('MenuItem', false), default: null },
    name: { type: String, trim: true, maxlength: 120, required: true },
    unitPriceLkr: { type: Number, min: 0, required: true },
    quantity: { type: Number, min: 1, required: true },
    addedByCustomerId: { ...ref('Customer', false), default: null },
  },
  { _id: false },
);

const checkoutAllocationSchema = new Schema(
  {
    customerId: ref('Customer'),
    percentage: { type: Number, min: 0, max: 100, default: null },
    assignedAmountLkr: { type: Number, min: 0, required: true },
    isPaid: { type: Boolean, default: false },
  },
  { _id: false },
);

const queueStateSchema = new Schema(
  {
    turnOrderCustomerIds: { type: [ref('Customer')], default: [] },
    currentTurnIndex: { type: Number, min: 0, default: 0, required: true },
    activeCustomerId: { ...ref('Customer', false), default: null },
    turnExpiresAt: { type: Date, default: null },
    isQueueFinished: { type: Boolean, default: false },
  },
  { _id: false },
);

const contributionSchema = new Schema(
  {
    customerId: ref('Customer'),
    amountLkr: { type: Number, min: 0, required: true },
    type: { type: String, enum: contributionTypes, required: true },
    paidAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const checkoutSchema = new Schema(
  {
    cartId: ref('Cart'),
    visitId: ref('TableVisit'),
    tableId: { ...ref('DiningTable', false), default: null },
    round: { type: Number, min: 1, required: true },
    status: { type: String, enum: checkoutStatuses, default: 'splitting', required: true },
    splitMode: { type: String, enum: splitModes, required: true },
    totalAmountLkr: { type: Number, min: 0, required: true },
    paidAmountLkr: { type: Number, min: 0, default: 0, required: true },
    remainingAmountLkr: { type: Number, min: 0, required: true },
    items: { type: [checkoutItemSchema], required: true },
    allocations: { type: [checkoutAllocationSchema], default: [] },
    queueState: { type: queueStateSchema, default: null },
    contributions: { type: [contributionSchema], default: [] },
  },
  options,
);

checkoutSchema.index(
  { cartId: 1, round: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['splitting', 'paying', 'paid'] } } },
);
checkoutSchema.index({ visitId: 1, status: 1 });
checkoutSchema.index(
  { cartId: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['splitting', 'paying'] } } },
);

export type CheckoutData = InferSchemaType<typeof checkoutSchema>;
export const Checkout = model('Checkout', checkoutSchema);
