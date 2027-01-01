import { model, Schema, type InferSchemaType } from 'mongoose';
import { options, ref } from './fields.js';

export const orderStatuses = ['received', 'preparing', 'ready', 'served'] as const;
export type OrderStatus = (typeof orderStatuses)[number];

export const orderChannelTypes = ['dine-in', 'takeaway'] as const;
export type OrderChannelType = (typeof orderChannelTypes)[number];

const orderItemSchema = new Schema(
  {
    menuItemId: ref('MenuItem'),
    name: { type: String, trim: true, maxlength: 120, required: true },
    quantity: { type: Number, min: 1, required: true },
    unitPriceLkr: { type: Number, min: 0, required: true },
  },
  { _id: false },
);

const statusHistorySchema = new Schema(
  {
    status: { type: String, enum: orderStatuses, required: true },
    changedAt: { type: Date, default: Date.now, required: true },
    updatedByUserId: { ...ref('User', false), default: null },
  },
  { _id: false },
);

const orderSchema = new Schema(
  {
    orderType: { type: String, enum: orderChannelTypes, default: 'dine-in', required: true },
    pickupCode: { type: String, trim: true, maxlength: 20, default: null },
    checkoutId: ref('Checkout'),
    visitId: ref('TableVisit'),
    tableId: { ...ref('DiningTable', false), default: null },
    tableLabel: { type: String, trim: true, maxlength: 30, default: 'Takeaway' },
    hall: { type: String, trim: true, maxlength: 80, default: 'Takeaway' },
    round: { type: Number, min: 1, required: true },
    participantCustomerIds: [ref('Customer')],
    items: { type: [orderItemSchema], required: true },
    totalAmountLkr: { type: Number, min: 0, required: true },
    status: { type: String, enum: orderStatuses, default: 'received', required: true },
    statusHistory: {
      type: [statusHistorySchema],
      default: () => [{ status: 'received', changedAt: new Date(), updatedByUserId: null }],
    },
  },
  options,
);

orderSchema.index({ checkoutId: 1 }, { unique: true });
orderSchema.index({ visitId: 1, round: 1 }, { unique: true });
orderSchema.index({ status: 1, createdAt: 1 });
orderSchema.index({ participantCustomerIds: 1, createdAt: -1 });

export type OrderData = InferSchemaType<typeof orderSchema>;
export const Order = model('Order', orderSchema);
