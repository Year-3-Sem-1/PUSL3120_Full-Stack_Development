import { DiningTable } from '../model/dining.js';

export const tableQrTokens = {
  id: '005-table-qr-tokens',
  async up() {
    await DiningTable.collection.updateMany(
      { qrToken: { $exists: false } },
      { $set: { qrToken: null, qrTokenIssuedAt: null, cleaningUntil: null } },
      { writeConcern: { w: 'majority' } },
    );
    await DiningTable.createIndexes();
  },
};
