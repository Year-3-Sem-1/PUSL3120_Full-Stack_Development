import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Password hashing (bcrypt cost 12) and MongoDB transactions are slower
    // than the default 5 second budget.
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // The integration suite owns a single test database connection.
    fileParallelism: false,
    sequence: { concurrent: false },
  },
});
