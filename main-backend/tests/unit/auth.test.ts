import { describe, expect, it } from 'vitest';
import { publicCustomerUser, publicStaffUser } from '../../src/services/auth.js';
import { hashPassword, verifyPassword } from '../../src/utils/password.js';
import { credentials, registration, staffRegistration } from '../../src/validators/auth.js';

const validPassword = 'CorrectHorse9Battery'; // 20 characters: lower, upper, digit

function passwordPaths(error: { issues: { path: PropertyKey[] }[] }) {
  return error.issues.map((issue) => issue.path.join('.'));
}

describe('registration schema', () => {
  it('accepts a valid customer payload and normalizes name and email', () => {
    const result = registration.safeParse({
      name: '  Nimal Perera  ',
      email: '  NIMAL@Example.COM ',
      password: validPassword,
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toEqual({
      name: 'Nimal Perera',
      email: 'nimal@example.com',
      password: validPassword,
    });
    expect(result.data.phone).toBeUndefined();
  });

  it('accepts an explicit null phone', () => {
    const result = registration.safeParse({
      name: 'Nimal Perera',
      email: 'nimal@example.com',
      phone: null,
      password: validPassword,
    });

    expect(result.success).toBe(true);
  });

  it.each([
    ['too short', 'Short1A'],
    ['missing upper case', 'correcthorse9battery'],
    ['missing lower case', 'CORRECTHORSE9BATTERY'],
    ['missing digit', 'CorrectHorseBattery'],
  ])('rejects a password that is %s', (_label, password) => {
    const result = registration.safeParse({
      name: 'Nimal Perera',
      email: 'nimal@example.com',
      password,
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(passwordPaths(result.error)).toContain('password');
  });

  it('rejects a password longer than 72 UTF-8 bytes', () => {
    const result = registration.safeParse({
      name: 'Nimal Perera',
      email: 'nimal@example.com',
      password: `Aa1${'x'.repeat(70)}`, // 73 ASCII bytes
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(passwordPaths(result.error)).toContain('password');
  });

  it('counts multi-byte characters when enforcing the 72-byte limit', () => {
    const result = registration.safeParse({
      name: 'Nimal Perera',
      email: 'nimal@example.com',
      password: `Aa1${'😀'.repeat(18)}`, // 3 + 72 bytes
    });

    expect(result.success).toBe(false);
  });

  it('accepts a password of exactly 72 bytes', () => {
    const result = registration.safeParse({
      name: 'Nimal Perera',
      email: 'nimal@example.com',
      password: `Aa1${'x'.repeat(69)}`,
    });

    expect(result.success).toBe(true);
  });

  it('rejects unknown fields, invalid email, and a missing name', () => {
    const unknownField = registration.safeParse({
      name: 'Nimal Perera',
      email: 'nimal@example.com',
      password: validPassword,
      role: 'admin',
    });
    const invalidEmail = registration.safeParse({
      name: 'Nimal Perera',
      email: 'not-an-email',
      password: validPassword,
    });
    const missingName = registration.safeParse({
      email: 'nimal@example.com',
      password: validPassword,
    });

    expect(unknownField.success).toBe(false);
    expect(invalidEmail.success).toBe(false);
    expect(missingName.success).toBe(false);
  });
});

describe('login credentials schema', () => {
  it('accepts existing passwords that do not meet the complexity rule', () => {
    const result = credentials.safeParse({ email: 'nimal@example.com', password: 'x' });

    expect(result.success).toBe(true);
  });

  it('rejects an empty password and unknown fields', () => {
    const empty = credentials.safeParse({ email: 'nimal@example.com', password: '' });
    const unknown = credentials.safeParse({
      email: 'nimal@example.com',
      password: validPassword,
      name: 'Nimal',
    });

    expect(empty.success).toBe(false);
    expect(unknown.success).toBe(false);
    if (empty.success) return;
    expect(passwordPaths(empty.error)).toContain('password');
  });
});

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

describe('password hashing', () => {
  it('hashes a password and verifies only the matching value', async () => {
    const hash = await hashPassword(validPassword);

    expect(hash).toMatch(/^\$2[aby]\$\d{2}\$.{53}$/);
    expect(hash).not.toContain(validPassword);
    expect(await verifyPassword(validPassword, hash)).toBe(true);
    expect(await verifyPassword('WrongHorse9Battery', hash)).toBe(false);
  });

  it('returns false for a missing or malformed stored hash', async () => {
    expect(await verifyPassword(validPassword, undefined)).toBe(false);
    expect(await verifyPassword(validPassword, 'not-a-bcrypt-hash')).toBe(false);
  });

  it('refuses to hash or verify passwords beyond 72 UTF-8 bytes', async () => {
    const tooLong = `Aa1${'x'.repeat(70)}`;
    const hash = await hashPassword(validPassword);

    // hashPassword throws synchronously, before it returns a promise.
    expect(() => hashPassword(tooLong)).toThrow(RangeError);
    expect(await verifyPassword(tooLong, hash)).toBe(false);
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

  it('maps a customer document with a string id and the customer role', () => {
    const user = publicCustomerUser({
      _id: { toString: () => '66f1a2b3c4d5e6f7a8b9c0d2' },
      name: 'Nimal Perera',
      email: 'nimal@example.com',
      phone: '+94 77 123 4567',
    });

    expect(user).toEqual({
      id: '66f1a2b3c4d5e6f7a8b9c0d2',
      accountType: 'customer',
      name: 'Nimal Perera',
      email: 'nimal@example.com',
      phone: '+94 77 123 4567',
      role: 'customer',
    });
  });
});
