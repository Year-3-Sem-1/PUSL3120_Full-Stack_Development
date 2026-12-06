import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { digest, integer, options, ref, text } from './fields.js';

const tableSchema = new Schema({
  label: { ...text(40), uppercase: true },
  capacity: integer(1, 50),
  activeVisitId: ref('TableVisit', false),
  enabled: { type: Boolean, default: true, required: true },
  scheduleRevision: { ...integer(0), default: 0, select: false },
}, options);
tableSchema.index({ label: 1 }, { unique: true });

const visitSchema = new Schema({
  tableId: ref('DiningTable'),
  source: { type: String, enum: ['reservation', 'walk-in'], required: true },
  customerId: { ...ref('Customer', false), required(this: { source: string }) { return this.source === 'reservation'; } },
  partySize: integer(1, 50),
  status: { type: String, enum: ['reserved', 'seated', 'cleaning', 'closed', 'cancelled', 'no-show'], required: true },
  startsAt: { type: Date, required: true },
  plannedEndAt: { type: Date, required: true },
  blockedUntil: { type: Date, required: true },
  cleaningBufferMinutes: integer(0, 120),
  seatedAt: Date,
  departedAt: Date,
  cleanedAt: Date,
  seatedBy: ref('User', false),
  qrTokenHash: digest,
  qrExpiresAt: Date,
}, options);
visitSchema.set('toJSON', {
  transform(_document, result: Record<string, unknown>) { delete result.qrTokenHash; return result; },
});
visitSchema.pre('validate', function () {
  if (this.plannedEndAt <= this.startsAt) this.invalidate('plannedEndAt', 'End must follow start');
  if (this.plannedEndAt && this.blockedUntil?.getTime() !== this.plannedEndAt.getTime() + this.cleaningBufferMinutes * 60_000) {
    this.invalidate('blockedUntil', 'Blocked time must include the cleaning buffer');
  }
});
visitSchema.index({ tableId: 1, status: 1, startsAt: 1, blockedUntil: 1 });
visitSchema.index({ customerId: 1, startsAt: -1 });
visitSchema.index({ tableId: 1 }, {
  name: 'one_physical_visit_per_table',
  unique: true,
  partialFilterExpression: { status: { $in: ['seated', 'cleaning'] } },
});
visitSchema.index({ qrTokenHash: 1 }, { unique: true, sparse: true });

export const DiningTable = model('DiningTable', tableSchema);
export const TableVisit = model('TableVisit', visitSchema);
export type DiningTableDocument = HydratedDocument<InferSchemaType<typeof tableSchema>>;
export type TableVisitDocument = HydratedDocument<InferSchemaType<typeof visitSchema>>;
