import bcrypt from 'bcryptjs';

const workFactor = 12;
const dummyHash = bcrypt.hash('dummy comparison for absent accounts', workFactor);

export function hashPassword(password: string): Promise<string> {
  if (bcrypt.truncates(password)) throw new RangeError('Password exceeds 72 UTF-8 bytes');
  return bcrypt.hash(password, workFactor);
}

export async function verifyPassword(password: string, storedHash?: string): Promise<boolean> {
  if (bcrypt.truncates(password)) return false;
  const knownHash = typeof storedHash === 'string' && /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(storedHash);
  const matches = await bcrypt.compare(password, knownHash ? storedHash : await dummyHash);
  return knownHash && matches;
}
