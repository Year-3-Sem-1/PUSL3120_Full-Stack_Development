// Runs before every test file.
import "@testing-library/jest-dom";
import { TextDecoder, TextEncoder } from "node:util";

// Browsers have these, but Jest's simulated browser (jsdom) does not.
Object.assign(globalThis, { TextDecoder, TextEncoder });
