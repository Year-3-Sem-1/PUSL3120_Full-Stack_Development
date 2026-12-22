/** @type {import('jest').Config} */
export default {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.ts'],
  // SWC turns TypeScript into JavaScript. It does not check types; that is what
  // `npm run typecheck` is for.
  transform: {
    '^.+\\.ts$': ['@swc/jest', { jsc: { parser: { syntax: 'typescript' }, target: 'es2022' } }],
  },
  // Source files import each other as './file.js' (the compiled name), but the
  // tests run the original './file.ts', so the extension is dropped here.
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  // Password hashing (bcrypt cost 12) and MongoDB transactions are slower
  // than the default 5 second budget.
  testTimeout: 30_000,
};
