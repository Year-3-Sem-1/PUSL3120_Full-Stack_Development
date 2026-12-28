import { TableVisit } from '../model/dining.js';

// Creates the indexes for held tables: one hold per customer, and automatic
// deletion of holds that ran out.
export const tableHolds = {
  id: '007-table-holds',
  async up() {
    await TableVisit.createIndexes();
  },
};
