import { Customer, User } from '../model/accounts.js';
import { RefreshToken } from '../model/refresh-token.js';

export const splitCustomersAndStaff = {
  id: '003-split-customers-and-staff',
  async up() {
    await Customer.createCollection();
    await Customer.createIndexes();

    const legacyCustomers = await User.collection.find({ role: 'customer' }).toArray();
    const customerIds = new Set(legacyCustomers.map((doc) => doc._id.toString()));

    if (legacyCustomers.length > 0) {
      await Customer.collection.bulkWrite(
        legacyCustomers.map((doc) => ({
          updateOne: {
            filter: { _id: doc._id },
            update: {
              $setOnInsert: {
                name: doc.name,
                email: doc.email,
                passwordHash: doc.passwordHash,
                phone: doc.phone ?? null,
                noShowCount: 0,
                disabledAt: doc.disabledAt ?? null,
                createdAt: doc.createdAt ?? new Date(),
                updatedAt: doc.updatedAt ?? new Date(),
              },
            },
            upsert: true,
          },
        })),
        { writeConcern: { w: 'majority' } },
      );
      await User.collection.deleteMany(
        { _id: { $in: legacyCustomers.map((doc) => doc._id) } },
        { writeConcern: { w: 'majority' } },
      );
    }

    const legacyTokens = await RefreshToken.collection
      .find({ accountType: { $exists: false }, userId: { $exists: true } })
      .toArray();
    if (legacyTokens.length > 0) {
      await RefreshToken.collection.bulkWrite(
        legacyTokens.map((token) => ({
          updateOne: {
            filter: { _id: token._id },
            update: {
              $set: {
                accountType: customerIds.has(String(token.userId)) ? 'customer' : 'staff',
                accountId: token.userId,
              },
              $unset: { userId: '' },
            },
          },
        })),
        { writeConcern: { w: 'majority' } },
      );
    }

    await RefreshToken.syncIndexes();
  },
};
