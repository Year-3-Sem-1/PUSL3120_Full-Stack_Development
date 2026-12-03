import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { readMongoUri } from '../config/env.js';
import { migrationStatus, runMigrations } from '../migrations/runner.js';

try {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--status')) {
    throw new Error('Usage: migrate [--status]');
  }
  const mongoose = await connectDatabase(readMongoUri());
  const database = mongoose.connection.db;
  if (!database) throw new Error('MongoDB connection did not provide a database');
  console.log(`MongoDB database: ${database.databaseName}`);

  if (args[0] === '--status') {
    for (const { id, appliedAt } of await migrationStatus(database)) {
      console.log(`${id}: ${appliedAt ? `applied ${appliedAt.toISOString()}` : 'pending'}`);
    }
  } else {
    await runMigrations(database);
  }
} catch (error) {
  console.error('Migration command failed:', error instanceof Error ? error.message : 'Unexpected error');
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
