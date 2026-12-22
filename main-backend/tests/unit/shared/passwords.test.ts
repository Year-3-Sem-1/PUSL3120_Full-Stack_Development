import { hashPassword, verifyPassword } from '../../../src/utils/password.js';
import { credentials } from '../../../src/validators/auth.js';

const validPassword = 'CorrectHorse9Battery'; // 20 characters: lower, upper, digit

function passwordPaths(error: { issues: { path: PropertyKey[] }[] }) {
  return error.issues.map((issue) => issue.path.join('.'));
}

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
