import { RefreshToken } from '../model/refresh-token.js';

export const backfillRefreshSessionIds = {
  id: '002-backfill-refresh-session-ids',
  async up() {
    await RefreshToken.collection.updateMany(
      { sessionId: null },
      [{ $set: { sessionId: '$_id' } }],
      { writeConcern: { w: 'majority' } },
    );
  },
};
