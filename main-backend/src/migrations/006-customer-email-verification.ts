import { Customer } from '../model/accounts.js';

// Existing customers were created before signup verification existed, so keep
// them able to sign in. New customers start unverified with a null timestamp.
export const customerEmailVerification = {
  id: '006-customer-email-verification',
  async up() {
    await Customer.collection.updateMany(
      { emailVerifiedAt: { $exists: false } },
      {
        $set: {
          emailVerifiedAt: new Date(),
          verificationOtpHash: null,
          verificationOtpExpiresAt: null,
          verificationOtpAttempts: 0,
          verificationOtpLastSentAt: null,
        },
      },
      { writeConcern: { w: 'majority' } },
    );
  },
};
