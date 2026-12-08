import { model, Schema, Types, type InferSchemaType } from 'mongoose';
import { currency, digest, embedded, integer, options, orderStatuses, orderTypes, ref, text } from './fields.js';

const pickupSchema = new Schema({
  startsAt: { type: Date, required: true },
  endsAt: { type: Date, required: true },
  capacity: integer(1, 1000),
  confirmedCount: { ...integer(0, 1000), default: 0 },
  enabled: { type: Boolean, default: true, required: true },
}, options);
pickupSchema.pre('validate', function () {
  if (this.endsAt <= this.startsAt) this.invalidate('endsAt', 'End must follow start');
  if (this.confirmedCount > this.capacity) this.invalidate('capacity', 'Cannot remove already booked capacity');
});
pickupSchema.index({ startsAt: 1 }, { unique: true });

const participant = new Schema({ userId: ref('Customer'), readyAt: Date }, embedded);
const cartLine = new Schema({
  _id: { type: Schema.Types.ObjectId, required: true, default: () => new Types.ObjectId() },
  menuItemId: ref('MenuItem'),
  addedBy: ref('Customer'),
  quantity: integer(1, 99),
  sharedWith: [ref('Customer')],
});

const cartSchema = new Schema({
  type: { type: String, enum: orderTypes, required: true },
  visitId: { ...ref('TableVisit', false), required(this: { type: string }) { return this.type === 'dine-in'; } },
  pickupWindowId: ref('PickupWindow', false),
  hostId: ref('Customer'),
  participants: { type: [participant], validate: (members: unknown[]) => members.length > 0 && members.length <= 50 },
  lines: { type: [cartLine], validate: (lines: unknown[]) => lines.length <= 100 },
  round: { ...integer(1), default: 1 },
  status: { type: String, enum: ['open', 'locked', 'complete', 'closed'], default: 'open', required: true },
  currentCheckoutId: { ...ref('Checkout', false), required(this: { status: string }) { return this.status === 'locked'; } },
  inviteTokenHash: digest,
  inviteExpiresAt: Date,
}, options);
cartSchema.set('toJSON', {
  transform(_document, result: Record<string, unknown>) { delete result.inviteTokenHash; return result; },
});
cartSchema.pre('validate', function () {
  if (this.type === 'takeaway' && this.visitId) this.invalidate('visitId', 'Takeaway does not use tables');
  if (this.type === 'dine-in' && this.pickupWindowId) this.invalidate('pickupWindowId', 'Dine-in does not use pickup windows');
  const memberIds = new Set(this.participants.map(({ userId }) => String(userId)));
  if (!memberIds.has(String(this.hostId)) || memberIds.size !== this.participants.length) {
    this.invalidate('participants', 'Members must be unique and include the host');
  }
  if (this.lines.some(({ addedBy, sharedWith }) => !memberIds.has(String(addedBy))
    || sharedWith.some((userId) => !memberIds.has(String(userId)))
    || new Set(sharedWith.map(String)).size !== sharedWith.length)) {
    this.invalidate('lines', 'Item owners and shared diners must be cart members; shared diners cannot repeat');
  }
});
cartSchema.index({ visitId: 1 }, { unique: true, sparse: true });
cartSchema.index({ inviteTokenHash: 1 }, { unique: true, sparse: true });
cartSchema.index({ 'participants.userId': 1, updatedAt: -1 });

const pricedLine = new Schema({
  cartLineId: { type: Schema.Types.ObjectId, required: true },
  menuItemId: ref('MenuItem'),
  name: text(120),
  addedBy: ref('Customer'),
  quantity: integer(1, 99),
  unitPriceMinor: integer(1, 100_000_000),
}, embedded);

const share = new Schema({ userId: ref('Customer'), amountMinor: integer(0) }, embedded);
const contribution = new Schema({
  paidBy: ref('Customer'),
  idempotencyKey: { ...text(128), select: false },
  mode: { type: String, enum: ['share', 'cover-balance'], required: true },
  amountMinor: integer(1),
  paidAt: { type: Date, required: true },
}, embedded);

const checkoutSchema = new Schema({
  cartId: ref('Cart'),
  round: integer(1),
  revision: integer(1),
  status: { type: String, enum: ['open', 'invalidated', 'confirmed'], default: 'open', required: true },
  pickupWindowId: ref('PickupWindow', false),
  invalidatedAt: Date,
  invalidationReason: { type: String, enum: ['menu-changed', 'pickup-unavailable', 'visit-ended', 'host-reopened'] },
  currency,
  lines: { type: [pricedLine], validate: (lines: unknown[]) => lines.length > 0 && lines.length <= 100 },
  splitMode: { type: String, enum: ['own-items', 'equal', 'percentage', 'custom', 'one-payer'], required: true },
  shares: { type: [share], validate: (shares: unknown[]) => shares.length > 0 && shares.length <= 50 },
  totalMinor: integer(1),
  contributions: { type: [contribution], validate: (payments: unknown[]) => payments.length <= 50 },
}, options);
checkoutSchema.pre('validate', function () {
  const lineTotal = this.lines.reduce((sum, line) => sum + line.quantity * line.unitPriceMinor, 0);
  const shareTotal = this.shares.reduce((sum, entry) => sum + entry.amountMinor, 0);
  if (lineTotal !== this.totalMinor || shareTotal !== this.totalMinor) {
    this.invalidate('totalMinor', 'Priced lines and allocated shares must both equal the total');
  }
  const memberIds = new Set(this.shares.map(({ userId }) => String(userId)));
  if (memberIds.size !== this.shares.length) this.invalidate('shares', 'Members cannot repeat');
  let paid = 0;
  const payers = new Set();
  for (const payment of this.contributions) {
    const member = this.shares.find(({ userId }) => String(userId) === String(payment.paidBy));
    const payer = String(payment.paidBy);
    if (!member || (payment.mode === 'share' && (payment.amountMinor !== member.amountMinor || payers.has(payer)))
      || (payment.mode === 'cover-balance' && payment.amountMinor !== this.totalMinor - paid)) {
      this.invalidate('contributions', 'Payments must cover a member share or the entire remaining balance');
    }
    payers.add(payer);
    paid += payment.amountMinor;
  }
  if (paid > this.totalMinor || (this.status === 'confirmed' && paid !== this.totalMinor)) {
    this.invalidate('contributions', 'Confirmed checkouts must be paid in full without overpayment');
  }
});
checkoutSchema.index({ cartId: 1, round: 1, revision: 1 }, { unique: true });
checkoutSchema.index({ cartId: 1 }, { unique: true, partialFilterExpression: { status: 'open' } });

const statusEntry = new Schema({
  status: { type: String, enum: orderStatuses, required: true },
  at: { type: Date, required: true },
  by: ref('User', false),
}, embedded);

const orderSchema = new Schema({
  checkoutId: ref('Checkout'),
  cartId: ref('Cart'),
  round: integer(1),
  participantIds: [ref('Customer')],
  type: { type: String, enum: orderTypes, required: true },
  visitId: ref('TableVisit', false),
  tableLabel: { ...text(40), required(this: { type: string }) { return this.type === 'dine-in'; } },
  pickupWindowId: ref('PickupWindow', false),
  pickupStartsAt: Date,
  pickupEndsAt: Date,
  collectionCode: { ...text(20), required(this: { type: string }) { return this.type === 'takeaway'; } },
  currency,
  totalMinor: integer(1),
  lines: { type: [pricedLine], validate: (lines: unknown[]) => lines.length > 0 && lines.length <= 100 },
  status: { type: String, enum: orderStatuses, default: 'received', required: true },
  statusHistory: [statusEntry],
}, options);
orderSchema.index({ checkoutId: 1 }, { unique: true });
orderSchema.index({ cartId: 1, round: 1 }, { unique: true });
orderSchema.index({ collectionCode: 1 }, { unique: true, sparse: true });
orderSchema.index({ status: 1, createdAt: 1 });
orderSchema.index({ participantIds: 1, createdAt: -1 });

export const PickupWindow = model('PickupWindow', pickupSchema);
export const Cart = model('Cart', cartSchema);
export const Checkout = model('Checkout', checkoutSchema);
export const Order = model('Order', orderSchema);
export type CartData = InferSchemaType<typeof cartSchema>;
export type CheckoutData = InferSchemaType<typeof checkoutSchema>;
export type PricedLine = InferSchemaType<typeof pricedLine>;
