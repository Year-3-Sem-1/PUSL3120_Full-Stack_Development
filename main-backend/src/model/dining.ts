import { model, Schema, type InferSchemaType } from 'mongoose';
import { digest, embedded, integer, options, ref, text } from './fields.js';

export const tableTypes = ['walk-in', 'reservable'] as const;
export type TableType = (typeof tableTypes)[number];

export const visitTypes = ['walk-in', 'reservation'] as const;
export type VisitType = (typeof visitTypes)[number];

export const visitStatuses = ['held', 'reserved', 'seated', 'closed', 'cancelled', 'no-show'] as const;
export type VisitStatus = (typeof visitStatuses)[number];

// The tablet that stands on a table and shows its QR code. It authenticates
// with a long random device token; only the token's SHA-256 hash is stored, so
// a database leak does not let anyone impersonate a table screen.
const displayDeviceSchema = new Schema(
  {
    tokenHash: { ...digest, required: true },
    pairedAt: { type: Date, required: true },
    pairedByUserId: ref('User'),
    lastSeenAt: { type: Date, required: true },
  },
  embedded,
);

const diningTableSchema = new Schema(
  {
    label: text(30),
    hall: text(80),
    tableType: { type: String, enum: tableTypes, required: true },
    capacity: integer(1, 30),
    qrCodeSlug: { type: String, trim: true, lowercase: true, maxlength: 64, required: true },
    activeVisitId: { ...ref('TableVisit', false), default: null },
    isActive: { type: Boolean, default: true },
    qrToken: { type: String, match: /^[A-Za-z0-9_-]{43}$/, default: null },
    qrTokenIssuedAt: { type: Date, default: null },
    cleaningUntil: { type: Date, default: null },
    // null = no device paired. Pairing replaces the whole object, so the
    // previous device's token stops working at once (one device per table).
    displayDevice: { type: displayDeviceSchema, default: null },
    // Goes up with every hold, so two holds on one table can't be saved at once.
    holdCount: { ...integer(0), default: 0 },
  },
  options,
);

diningTableSchema.index({ label: 1 }, { unique: true });
diningTableSchema.index({ qrCodeSlug: 1 }, { unique: true });
diningTableSchema.index({ tableType: 1, isActive: 1 });
// A sparse index would still index `displayDevice: null`, so a partial filter
// limits the unique constraint to tables that actually have a paired device.
diningTableSchema.index(
  { 'displayDevice.tokenHash': 1 },
  { unique: true, partialFilterExpression: { 'displayDevice.tokenHash': { $type: 'string' } } },
);

diningTableSchema.index({ qrToken: 1 }, { unique: true, partialFilterExpression: { qrToken: { $type: 'string' } } });

const tableVisitSchema = new Schema(
  {
    tableId: ref('DiningTable'),
    hostCustomerId: { ...ref('Customer', false), default: null },
    hostName: { type: String, trim: true, maxlength: 100, default: 'Guest' },
    visitType: { type: String, enum: visitTypes, required: true },
    partySize: integer(1, 30),
    joinPin: { type: String, match: /^\d{4}$/, required: true },
    status: { type: String, enum: visitStatuses, default: 'reserved', required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    heldUntil: { type: Date, default: null },
    checkedInAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
    warningEmailSentAt: { type: Date, default: null },
    cancelledReason: { type: String, trim: true, maxlength: 200, default: null },
  },
  options,
);

tableVisitSchema.pre('validate', function () {
  if (this.endsAt <= this.startsAt) {
    this.invalidate('endsAt', 'End time must be after start time');
  }
});

tableVisitSchema.index({ tableId: 1, startsAt: 1, endsAt: 1, status: 1 });
tableVisitSchema.index({ status: 1, startsAt: 1 });
tableVisitSchema.index({ hostCustomerId: 1, status: 1 });
tableVisitSchema.index({ tableId: 1 }, { unique: true, partialFilterExpression: { status: 'seated' } });
// A customer can hold only one table at a time.
tableVisitSchema.index({ hostCustomerId: 1 }, { unique: true, partialFilterExpression: { status: 'held' } });
// MongoDB deletes holds by itself once their time has run out.
tableVisitSchema.index({ heldUntil: 1 }, { expireAfterSeconds: 0, partialFilterExpression: { status: 'held' } });

export type DiningTableData = InferSchemaType<typeof diningTableSchema>;
export const DiningTable = model('DiningTable', diningTableSchema);

export type TableVisitData = InferSchemaType<typeof tableVisitSchema>;
export const TableVisit = model('TableVisit', tableVisitSchema);
