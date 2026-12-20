import { DiningTable } from '../model/dining.js';

// Adds the paired table-display device to each table. Existing tables start
// with no device, and the unique index on the device token hash is created.
export const tableDisplayDevices = {
  id: '004-table-display-devices',
  async up() {
    await DiningTable.collection.updateMany(
      { displayDevice: { $exists: false } },
      { $set: { displayDevice: null } },
      { writeConcern: { w: 'majority' } },
    );
    await DiningTable.createIndexes();
  },
};
