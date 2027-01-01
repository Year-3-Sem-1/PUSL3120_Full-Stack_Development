import { model, Schema, type InferSchemaType } from 'mongoose';
import { options, ref } from './fields.js';

export const cartStatuses = ['open', 'in-checkout', 'closed'] as const;
export type CartStatus = (typeof cartStatuses)[number];

export const orderTypes = ['dine-in', 'takeaway'] as const;
export type OrderType = (typeof orderTypes)[number];

const cartParticipantSchema = new Schema(
  {
    customerId: { ...ref('Customer', false), default: null },
    displayName: { type: String, trim: true, maxlength: 100, required: true },
    isHost: { type: Boolean, default: false },
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const cartItemShareSchema = new Schema(
  {
    customerId: ref('Customer'),
    quantity: { type: Number, min: 1, max: 50, required: true },
  },
  { _id: false },
);

const cartItemSchema = new Schema({
  menuItemId: { ...ref('MenuItem', false), default: null },
  name: { type: String, trim: true, maxlength: 120, required: true },
  unitPriceLkr: { type: Number, min: 0, required: true },
  quantity: { type: Number, min: 1, max: 50, required: true },
  addedByCustomerId: { ...ref('Customer', false), default: null },
  shares: { type: [cartItemShareSchema], default: [] },
});

const cartSchema = new Schema(
  {
    orderType: { type: String, enum: orderTypes, default: 'dine-in', required: true },
    takeawayCode: { type: String, trim: true, maxlength: 64, default: null },
    visitId: ref('TableVisit'),
    tableId: { ...ref('DiningTable', false), default: null },
    hostCustomerId: { ...ref('Customer', false), default: null },
    currentRound: { type: Number, min: 1, default: 1, required: true },
    status: { type: String, enum: cartStatuses, default: 'open', required: true },
    participants: { type: [cartParticipantSchema], default: [] },
    items: { type: [cartItemSchema], default: [] },
    activeCheckoutId: { ...ref('Checkout', false), default: null },
  },
  options,
);

cartSchema.index({ visitId: 1 }, { unique: true });
cartSchema.index({ takeawayCode: 1 }, { unique: true, partialFilterExpression: { takeawayCode: { $type: 'string' } } });
cartSchema.index({ tableId: 1, status: 1 });
cartSchema.index({ 'participants.customerId': 1, status: 1 });

export type CartData = InferSchemaType<typeof cartSchema>;
export const Cart = model('Cart', cartSchema);
