import {
  createTableSchema,
  updateSplitModeSchema,
  updateTableSchema,
  walkInSessionSchema,
} from '../../../src/validators/floors.js';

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
    expect(() => createTableSchema.parse({ label: 'A', hallType: 'walk-in', capacity: 4 })).toThrow();
    expect(() => createTableSchema.parse({ label: 'W-08', hallType: 'walk-in', capacity: 0 })).toThrow();
    expect(() => createTableSchema.parse({ label: 'W-08', hallType: 'walk-in', capacity: 31 })).toThrow();
  });

  it('BE-U03: updateTableSchema requires at least one field to be provided', () => {
    expect(() => updateTableSchema.parse({})).toThrow(/At least one field/);
    expect(updateTableSchema.parse({ capacity: 6 })).toEqual({ capacity: 6 });
  });

  it('BE-U04: walkInSessionSchema and updateSplitModeSchema enforce valid host, partySize, and splitMode', () => {
    expect(walkInSessionSchema.parse({ hostName: '  Kavindu  ', partySize: 3 })).toEqual({
      hostName: 'Kavindu',
      partySize: 3,
    });

    expect(() => walkInSessionSchema.parse({ hostName: 'K', partySize: 2 })).toThrow();
    expect(updateSplitModeSchema.parse({ splitMode: 'percentage' })).toEqual({
      splitMode: 'percentage',
    });
    expect(() => updateSplitModeSchema.parse({ splitMode: 'split-even' })).toThrow();
  });
});
