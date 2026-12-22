import { publicStaffUser } from '../../../src/services/auth.js';
import { staffRegistration } from '../../../src/validators/auth.js';

const validPassword = 'CorrectHorse9Battery'; // 20 characters: lower, upper, digit

describe('staff registration schema', () => {
  it.each(['kitchen', 'admin'])('accepts the %s role', (role) => {
    const result = staffRegistration.safeParse({
      name: 'Kasun Silva',
      email: 'kasun@example.com',
      password: validPassword,
      role,
    });

    expect(result.success).toBe(true);
  });

  it('rejects the customer role and a missing role', () => {
    const customerRole = staffRegistration.safeParse({
      name: 'Kasun Silva',
      email: 'kasun@example.com',
      password: validPassword,
      role: 'customer',
    });
    const missingRole = staffRegistration.safeParse({
      name: 'Kasun Silva',
      email: 'kasun@example.com',
      password: validPassword,
    });

    expect(customerRole.success).toBe(false);
    expect(missingRole.success).toBe(false);
  });
});

describe('public user mapping', () => {
  it('maps a staff document without exposing the password hash', () => {
    const user = publicStaffUser({
      _id: { toString: () => '66f1a2b3c4d5e6f7a8b9c0d1' },
      name: 'Kasun Silva',
      email: 'kasun@example.com',
      phone: null,
      role: 'admin',
    });

    expect(user).toEqual({
      id: '66f1a2b3c4d5e6f7a8b9c0d1',
      accountType: 'staff',
      name: 'Kasun Silva',
      email: 'kasun@example.com',
      phone: null,
      role: 'admin',
    });
    expect(user).not.toHaveProperty('passwordHash');
  });
});
