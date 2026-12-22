import mongoose from 'mongoose';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/database.js';
import { loadConfig } from '../../src/config/env.js';
import { resetTestMailbox, testMailer } from './mail.js';

const config = loadConfig();
const hookTimeout = 60_000;

function isLocalMongoUri(uri: string) {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol !== 'mongodb:') return false;
    return ['localhost', '127.0.0.1', '[::1]', '::1'].includes(parsed.hostname);
  } catch {
    return false;
  }
}

// Integration tests create and drop databases. Refuse a remote MONGODB_URI
// (for example a linked Atlas cluster) unless a disposable local test URI is
// supplied or the operator explicitly opts in.
const databaseUri = process.env.TEST_MONGODB_URI?.trim() || config.mongoUri;
if (!isLocalMongoUri(databaseUri) && process.env.ALLOW_REMOTE_TEST_DB !== 'true') {
  throw new Error(
    'Refusing to run database tests against a remote MongoDB. Set TEST_MONGODB_URI to a local replica set, or ALLOW_REMOTE_TEST_DB=true only for an isolated test cluster.',
  );
}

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
    await connectDatabase(withDatabase(databaseUri, databaseName));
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
    resetTestMailbox();
    app = createApp(config, testMailer);
  });
}
