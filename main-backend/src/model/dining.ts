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
    displayDevice: { type: displayDeviceSchema, default: null },
    holdCount: { ...integer(0), default: 0 },
    startCode: { type: String, match: /^\d{4}$/, default: null },
    startCodeExpiresAt: { type: Date, default: null },
  },
  options,
);

diningTableSchema.index({ label: 1 }, { unique: true });
diningTableSchema.index({ qrCodeSlug: 1 }, { unique: true });
diningTableSchema.index({ tableType: 1, isActive: 1 });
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
    codeHash: { ...digest, default: null },
    codeAttempts: { ...integer(0), default: 0 },
    codeSentAt: { type: Date, default: null },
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
tableVisitSchema.index({ hostCustomerId: 1 }, { unique: true, partialFilterExpression: { status: 'held' } });
tableVisitSchema.index({ heldUntil: 1 }, { expireAfterSeconds: 0, partialFilterExpression: { status: 'held' } });

export type DiningTableData = InferSchemaType<typeof diningTableSchema>;
export const DiningTable = model('DiningTable', diningTableSchema);

export type TableVisitData = InferSchemaType<typeof tableVisitSchema>;
export const TableVisit = model('TableVisit', tableVisitSchema);
