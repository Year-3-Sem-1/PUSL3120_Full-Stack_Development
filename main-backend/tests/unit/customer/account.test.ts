import { publicCustomerUser } from '../../../src/services/auth.js';
import { emailVerification, registration, resendVerification } from '../../../src/validators/auth.js';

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

describe('email verification schemas', () => {
  it('normalizes email and accepts a six-digit code', () => {
    const result = emailVerification.safeParse({ email: '  NIMAL@Example.COM ', otp: ' 012345 ' });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toEqual({ email: 'nimal@example.com', otp: '012345' });
  });

  it.each(['12345', '1234567', 'abcdef', '12 345'])('rejects an invalid OTP format: %s', (otp) => {
    const result = emailVerification.safeParse({ email: 'nimal@example.com', otp });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(passwordPaths(result.error)).toContain('otp');
  });

  it('rejects unknown fields on verification and resend payloads', () => {
    expect(emailVerification.safeParse({ email: 'nimal@example.com', otp: '123456', extra: true }).success).toBe(
      false,
    );
    expect(resendVerification.safeParse({ email: 'nimal@example.com', extra: true }).success).toBe(false);
    expect(resendVerification.safeParse({ email: 'not-an-email' }).success).toBe(false);
  });
});

describe('public user mapping', () => {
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
