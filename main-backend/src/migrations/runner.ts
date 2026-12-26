import { randomUUID } from 'node:crypto';
import type { Connection } from 'mongoose';
import { isDuplicateKey } from '../utils/http-error.js';
import { initializeSchema } from './001-initialize-schema.js';
import { backfillRefreshSessionIds } from './002-backfill-refresh-session-ids.js';
import { splitCustomersAndStaff } from './003-split-customers-and-staff.js';
import { tableDisplayDevices } from './004-table-display-devices.js';
import { tableQrTokens } from './005-table-qr-tokens.js';
import { customerEmailVerification } from './006-customer-email-verification.js';
import { tableHolds } from './007-table-holds.js';

type Database = NonNullable<Connection['db']>;
type MigrationRecord = { _id: string; appliedAt?: Date; startedAt?: Date; owner?: string };

const migrations = [
  initializeSchema,
  backfillRefreshSessionIds,
  splitCustomersAndStaff,
  tableDisplayDevices,
  tableQrTokens,
  customerEmailVerification,
  tableHolds,
];
const lockId = 'migration-lock';

function ledgerFor(database: Database) {
  return database.collection<MigrationRecord>('schema_migrations', {
    readPreference: 'primary',
    writeConcern: { w: 'majority' },
  });
}

export async function migrationStatus(database: Database) {
  const records = await ledgerFor(database)
    .find({ _id: { $in: migrations.map(({ id }) => id) } })
    .toArray();
  const applied = new Map(records.map(({ _id, appliedAt }) => [_id, appliedAt]));
  return migrations.map(({ id }) => ({ id, appliedAt: applied.get(id) ?? null }));
}

export async function runMigrations(database: Database) {
  const ledger = ledgerFor(database);
  const owner = randomUUID();
  try {
    await ledger.insertOne({ _id: lockId, owner, startedAt: new Date() });
  } catch (error) {
    if (isDuplicateKey(error)) throw new Error('Migration lock is held. Check for an active or interrupted migration.');
    throw error;
  }

  try {
    const pending = (await migrationStatus(database)).filter(({ appliedAt }) => !appliedAt);
    for (const migration of migrations) {
      if (!pending.some(({ id }) => id === migration.id)) continue;
      console.log(`Applying ${migration.id}`);
      await migration.up();
      await ledger.insertOne({ _id: migration.id, appliedAt: new Date() });
      console.log(`Applied ${migration.id}`);
    }
    if (!pending.length) console.log('No pending migrations');
  } finally {
    await ledger.deleteOne({ _id: lockId, owner });
  }
}
