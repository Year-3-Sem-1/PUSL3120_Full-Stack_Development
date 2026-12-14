import { Schema, model, type InferSchemaType } from 'mongoose';
import { digest, ref, options } from './fields.js';

export const accountTypes = ['customer', 'staff'] as const;
export type AccountType = (typeof accountTypes)[number];

const refreshTokenSchema = new Schema(
  {
    sessionId: ref('RefreshToken', false),
    accountType: { type: String, enum: accountTypes, required: true },
    accountId: { type: Schema.Types.ObjectId, required: true },
    tokenHash: { ...digest, required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    replacedByTokenHash: { ...digest, default: null },
    userAgent: { type: String, maxlength: 512, default: null },
    ipAddress: { type: String, maxlength: 64, default: null },
  },
  options,
);

refreshTokenSchema.set('toJSON', {
  transform(_document, result: Record<string, unknown>) {
    delete result.tokenHash;
    delete result.replacedByTokenHash;
    return result;
  },
});

refreshTokenSchema.index({ accountType: 1, accountId: 1 });
refreshTokenSchema.index({ sessionId: 1, revokedAt: 1 });
refreshTokenSchema.index({ tokenHash: 1 }, { unique: true });
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type RefreshTokenData = InferSchemaType<typeof refreshTokenSchema>;
export const RefreshToken = model('RefreshToken', refreshTokenSchema);
