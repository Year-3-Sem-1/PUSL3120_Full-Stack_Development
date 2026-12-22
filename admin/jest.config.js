/** @type {import('jest').Config} */
export default {
  testEnvironment: "jsdom",
  testMatch: ["<rootDir>/src/tests/**/*.test.{ts,tsx}"],
  setupFilesAfterEnv: ["<rootDir>/jest.setup.js"],
  // SWC turns TypeScript and JSX into JavaScript. It does not check types; that
  // is what `npm run build` (tsc) is for.
  transform: {
    "^.+\\.(js|tsx?)$": [
      "@swc/jest",
      {
        jsc: {
          parser: { syntax: "typescript", tsx: true },
          target: "es2022",
          transform: {
            react: { runtime: "automatic" },
            // Vite fills in import.meta.env; Jest has no equivalent, so tests
            // see an empty one and the code falls back to its defaults.
            optimizer: { globals: { vars: { "import.meta.env": "({})" } } },
          },
        },
      },
    ],
  },
  // Jest cannot read images or stylesheets, so imports of them become a stub.
  moduleNameMapper: { "\\.(css|webp|png|svg)$": "<rootDir>/src/tests/asset-stub.ts" },
  testTimeout: 15_000,
};
