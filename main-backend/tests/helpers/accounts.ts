import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { Customer, User } from '../../src/model/index.js';
import { hashPassword } from '../../src/utils/password.js';
import { app } from './app.js';

export const PASSWORD = 'CorrectHorse9Battery';

// Hashing is slow on purpose, so each test file hashes the password only once.
let passwordHash: Promise<string> | undefined;
function hashedPassword() {
  passwordHash ??= hashPassword(PASSWORD);
  return passwordHash;
}

export const uniqueEmail = (label: string) => `${label}-${randomUUID()}@example.test`;

/** Creates a staff account and returns its login details. */
export async function createStaff(role: 'admin' | 'kitchen') {
  const email = uniqueEmail(role);
  await User.create({ name: `Test ${role}`, email, passwordHash: await hashedPassword(), role });
  return { email, password: PASSWORD };
}

/** An access token for a new staff member, signed in through the tablet's `qr` client. */
export async function staffToken(role: 'admin' | 'kitchen' = 'kitchen') {
  const response = await request(app)
    .post('/api/auth/qr/login')
    .send(await createStaff(role))
    .expect(200);
  return response.body.accessToken as string;
}

/** An access token for a new customer, e.g. to prove customers are refused. */
export async function customerToken() {
  const email = uniqueEmail('customer');
  await Customer.create({
    name: 'Nimal Perera',
    email,
    passwordHash: await hashedPassword(),
    emailVerifiedAt: new Date(),
  });
  const response = await request(app).post('/api/auth/customer/login').send({ email, password: PASSWORD }).expect(200);
  return response.body.accessToken as string;
}
