import { customerAddItemSchema, customerJoinSessionSchema, customerPaySchema } from '../../../src/validators/floors.js';

describe('Floors & QR Validators (Backend Unit Tests)', () => {
  it('BE-U05: customer QR schemas enforce 4-digit join PIN, positive item qty, and valid LKR pay amount', () => {
    expect(customerJoinSessionSchema.parse({ joinPin: '4829' })).toEqual({ joinPin: '4829' });
    expect(() => customerJoinSessionSchema.parse({ joinPin: '48a9' })).toThrow();
    expect(() => customerJoinSessionSchema.parse({ joinPin: '123' })).toThrow();

    expect(customerAddItemSchema.parse({ name: 'Iced Tea', unitPriceLkr: 825, quantity: 2 })).toEqual({
      name: 'Iced Tea',
      unitPriceLkr: 825,
      quantity: 2,
    });
    expect(() => customerAddItemSchema.parse({ name: 'Iced Tea', unitPriceLkr: 825, quantity: 0 })).toThrow();

    expect(customerPaySchema.parse({ amountLkr: 1500 })).toEqual({ amountLkr: 1500 });
    expect(() => customerPaySchema.parse({ amountLkr: 0 })).toThrow();
  });
});
