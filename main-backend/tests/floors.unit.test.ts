import { describe, expect, it } from 'vitest';
import {
  createTableSchema,
  customerAddItemSchema,
  customerJoinSessionSchema,
  customerPaySchema,
  updateSplitModeSchema,
  updateTableSchema,
  walkInSessionSchema,
} from '../src/validators/floors.js';

describe('Floors & QR Validators (Backend Unit Tests)', () => {
  it('BE-U01: createTableSchema accepts valid table input and defaults isActive to true', () => {
    const parsed = createTableSchema.parse({
      label: ' W-08 ',
      hallType: 'walk-in',
      capacity: 4,
    });
    expect(parsed).toEqual({
      label: 'W-08',
      hallType: 'walk-in',
      capacity: 4,
      isActive: true,
    });
  });

  it('BE-U02: createTableSchema rejects capacity out of 1..30 range and short labels', () => {
    expect(() =>
      createTableSchema.parse({ label: 'A', hallType: 'walk-in', capacity: 4 }),
    ).toThrow();
    expect(() =>
      createTableSchema.parse({ label: 'W-08', hallType: 'walk-in', capacity: 0 }),
    ).toThrow();
    expect(() =>
      createTableSchema.parse({ label: 'W-08', hallType: 'walk-in', capacity: 31 }),
    ).toThrow();
  });

  it('BE-U03: updateTableSchema requires at least one field to be provided', () => {
    expect(() => updateTableSchema.parse({})).toThrow(/At least one field/);
    expect(updateTableSchema.parse({ capacity: 6 })).toEqual({ capacity: 6 });
  });

  it('BE-U04: walkInSessionSchema and updateSplitModeSchema enforce valid host, partySize, and splitMode', () => {
    expect(
      walkInSessionSchema.parse({ hostName: '  Kavindu  ', partySize: 3 }),
    ).toEqual({ hostName: 'Kavindu', partySize: 3 });

    expect(() => walkInSessionSchema.parse({ hostName: 'K', partySize: 2 })).toThrow();
    expect(updateSplitModeSchema.parse({ splitMode: 'percentage' })).toEqual({
      splitMode: 'percentage',
    });
    expect(() => updateSplitModeSchema.parse({ splitMode: 'split-even' })).toThrow();
  });

  it('BE-U05: customer QR schemas enforce 4-digit join PIN, positive item qty, and valid LKR pay amount', () => {
    expect(customerJoinSessionSchema.parse({ joinPin: '4829' })).toEqual({ joinPin: '4829' });
    expect(() => customerJoinSessionSchema.parse({ joinPin: '48a9' })).toThrow();
    expect(() => customerJoinSessionSchema.parse({ joinPin: '123' })).toThrow();

    expect(
      customerAddItemSchema.parse({ name: 'Iced Tea', unitPriceLkr: 825, quantity: 2 }),
    ).toEqual({ name: 'Iced Tea', unitPriceLkr: 825, quantity: 2 });
    expect(() =>
      customerAddItemSchema.parse({ name: 'Iced Tea', unitPriceLkr: 825, quantity: 0 }),
    ).toThrow();

    expect(customerPaySchema.parse({ amountLkr: 1500 })).toEqual({ amountLkr: 1500 });
    expect(() => customerPaySchema.parse({ amountLkr: 0 })).toThrow();
  });
});
