import { model, Schema, type InferSchemaType } from 'mongoose';
import { options, ref } from './fields.js';

export const cartStatuses = ['open', 'in-checkout', 'closed'] as const;
export type CartStatus = (typeof cartStatuses)[number];

const cartParticipantSchema = new Schema({
  customerId: ref('Customer'),
  displayName: { type: String, trim: true, maxlength: 100, required: true },
  joinedAt: { type: Date, default: Date.now },
}, { _id: false });

const cartItemSchema = new Schema({
  menuItemId: ref('MenuItem'),
  name: { type: String, trim: true, maxlength: 120, required: true },
  unitPriceLkr: { type: Number, min: 0, required: true },
  quantity: { type: Number, min: 1, max: 50, required: true },
  addedByCustomerId: ref('Customer'),
});

const cartSchema = new Schema({
  visitId: ref('TableVisit'),
  tableId: ref('DiningTable'),
  hostCustomerId: ref('Customer'),
  currentRound: { type: Number, min: 1, default: 1, required: true },
  status: { type: String, enum: cartStatuses, default: 'open', required: true },
  participants: { type: [cartParticipantSchema], default: [] },
  items: { type: [cartItemSchema], default: [] },
  activeCheckoutId: { ...ref('Checkout', false), default: null },
}, options);

cartSchema.index({ visitId: 1 }, { unique: true });
cartSchema.index({ tableId: 1, status: 1 });
cartSchema.index({ 'participants.customerId': 1, status: 1 });

export type CartData = InferSchemaType<typeof cartSchema>;
export const Cart = model('Cart', cartSchema);
