import { model, Schema, type InferSchemaType } from 'mongoose';
import { integer, options, ref, text } from './fields.js';

export const tableTypes = ['walk-in', 'reservable'] as const;
export type TableType = (typeof tableTypes)[number];

export const visitTypes = ['walk-in', 'reservation'] as const;
export type VisitType = (typeof visitTypes)[number];

export const visitStatuses = ['reserved', 'seated', 'closed', 'cancelled', 'no-show'] as const;
export type VisitStatus = (typeof visitStatuses)[number];

const diningTableSchema = new Schema(
  {
    label: text(30),
    hall: text(80),
    tableType: { type: String, enum: tableTypes, required: true },
    capacity: integer(1, 30),
    qrCodeSlug: { type: String, trim: true, lowercase: true, maxlength: 64, required: true },
    activeVisitId: { ...ref('TableVisit', false), default: null },
    isActive: { type: Boolean, default: true },
  },
  options,
);

diningTableSchema.index({ label: 1 }, { unique: true });
diningTableSchema.index({ qrCodeSlug: 1 }, { unique: true });
diningTableSchema.index({ tableType: 1, isActive: 1 });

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

export type DiningTableData = InferSchemaType<typeof diningTableSchema>;
export const DiningTable = model('DiningTable', diningTableSchema);

export type TableVisitData = InferSchemaType<typeof tableVisitSchema>;
export const TableVisit = model('TableVisit', tableVisitSchema);
