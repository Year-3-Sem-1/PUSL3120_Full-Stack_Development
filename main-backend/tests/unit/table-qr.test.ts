import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import { needsQrToken } from '../../src/services/table-qr.js';

type QrTable = Parameters<typeof needsQrToken>[0];

// A fixed "now" so the tests give the same result whenever they run.
const now = new Date('2026-12-20T12:00:00Z');
const minutesFromNow = (minutes: number) => new Date(now.getTime() + minutes * 60_000);

const table = (overrides: Partial<QrTable> = {}): QrTable => ({
  _id: new mongoose.Types.ObjectId(),
  isActive: true,
  qrToken: null,
  cleaningUntil: null,
  ...overrides,
});

describe('needsQrToken', () => {
  it('is true for an active table that has never had a token', () => {
    expect(needsQrToken(table(), now)).toBe(true);
  });

  it('is false when the table already has a token', () => {
    expect(needsQrToken(table({ qrToken: 'a'.repeat(43) }), now)).toBe(false);
  });

  it('is false while cleaning is still in progress', () => {
    expect(needsQrToken(table({ cleaningUntil: minutesFromNow(5) }), now)).toBe(false);
  });

  it('is true once cleaning has finished', () => {
    expect(needsQrToken(table({ cleaningUntil: minutesFromNow(-1) }), now)).toBe(true);
  });

  it('is true at the exact moment cleaning ends', () => {
    expect(needsQrToken(table({ cleaningUntil: now }), now)).toBe(true);
  });

  it('is false for a table that is out of service', () => {
    expect(needsQrToken(table({ isActive: false }), now)).toBe(false);
  });
});