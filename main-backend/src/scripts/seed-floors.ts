import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { loadConfig } from '../config/env.js';
import { seedDefaultFloorTables } from '../services/floors.js';

try {
  const config = loadConfig();
  await connectDatabase(config.mongoUri);
  const result = await seedDefaultFloorTables();
  console.log(
    result.seeded
      ? `Seeded ${result.count} starter dining tables.`
      : `Database already has ${result.count} dining tables; skipped seeding.`,
  );
} finally {
  await disconnectDatabase();
}
