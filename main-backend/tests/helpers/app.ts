import mongoose from 'mongoose';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/database.js';
import { loadConfig } from '../../src/config/env.js';

const config = loadConfig();
const hookTimeout = 60_000;

/** The app for the current test. Replaced before every test by setUpTestApp. */
export let app: ReturnType<typeof createApp>;

function withDatabase(uri: string, name: string) {
  const [base, query] = uri.split('?');
  const schemeEnd = base.indexOf('://') + 3;
  const pathStart = base.indexOf('/', schemeEnd);
  const root = pathStart === -1 ? base : base.slice(0, pathStart);
  return `${root}/${name}${query ? `?${query}` : ''}`;
}

/**
 * Gives the calling test file its own throwaway database, dropped at the end.
 * Keep the label short: Atlas limits database names to 38 bytes.
 */
export function setUpTestApp(label: string, models: { createIndexes(): Promise<unknown> }[]) {
  const databaseName = `rs_${label}_${process.pid}_${Date.now()}`;

  beforeAll(async () => {
    await connectDatabase(withDatabase(config.mongoUri, databaseName));
    await mongoose.connection.dropDatabase();
    // The app connects with autoIndex disabled; production applies these indexes
    // through migrations, so the test database must create them explicitly.
    await Promise.all(models.map((model) => model.createIndexes()));
  }, hookTimeout);

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  }, hookTimeout);

  beforeEach(() => {
    // A fresh app per test also resets the in-memory rate-limit stores, so tests
    // are not throttled while they exercise repeated sign-in flows.
    app = createApp(config);
  });
}
