/** @type {import('jest').Config} */
export default {
  testEnvironment: "node",
  testMatch: ["<rootDir>/src/tests/**/*.test.{ts,tsx}"],
  // SWC turns TypeScript into JavaScript. It does not check types; that
  // is what `npm run build` (tsc) is for.
  transform: {
    "^.+\\.(js|tsx?)$": [
      "@swc/jest",
      {
        jsc: {
          parser: { syntax: "typescript", tsx: true },
          target: "es2022",
        },
      },
    ],
  },
  testTimeout: 15_000,
};
