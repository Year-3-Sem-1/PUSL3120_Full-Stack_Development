import { createHash, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/database.js';
import { loadConfig } from '../../src/config/env.js';
import { Customer, RefreshToken, User } from '../../src/model/index.js';
import { hashPassword } from '../../src/utils/password.js';

type HttpResponse = { headers: Record<string, string | string[] | undefined> };

const config = loadConfig();
const databaseName = `restora_test_${process.pid}_${Date.now()}`;

function withDatabase(uri: string, name: string) {
  const [base, query] = uri.split('?');
  const schemeEnd = base.indexOf('://') + 3;
  const pathStart = base.indexOf('/', schemeEnd);
  const root = pathStart === -1 ? base : base.slice(0, pathStart);
  return `${root}/${name}${query ? `?${query}` : ''}`;
}

const databaseUri = withDatabase(config.mongoUri, databaseName);

let app: ReturnType<typeof createApp>;

function uniqueEmail(label: string) {
  return `${label}-${randomUUID()}@example.test`;
}

function customerPayload(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Nimal Perera',
    email: uniqueEmail('customer'),
    password: 'CorrectHorse9Battery',
    ...overrides,
  };
}

function setCookie(response: HttpResponse, name: string) {
  const raw = response.headers['set-cookie'];
  const cookies = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  const cookie = cookies.find((value) => value.startsWith(`${name}=`));
  if (!cookie) throw new Error(`Expected a ${name} cookie, received: ${cookies.join(' | ') || 'none'}`);
  return cookie;
}

function cookiePair(response: HttpResponse, name: string) {
  return setCookie(response, name).split(';', 1)[0];
}

function cookieValue(response: HttpResponse, name: string) {
  return cookiePair(response, name).slice(name.length + 1);
}

function decodeAccessToken(token: string) {
  const payload = token.split('.')[1];
  if (!payload) throw new Error('Access token is not a JWT');
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
    sub: string;
    act: string;
    sid: string;
    iat: number;
    exp: number;
  };
}

const register = (body: Record<string, unknown>) => request(app).post('/api/auth/register').send(body);

const customerLogin = (body: Record<string, unknown>) => request(app).post('/api/auth/customer/login').send(body);

const refreshCustomer = (cookie: string) =>
  request(app).post('/api/auth/refresh').set('Cookie', cookie).set('X-Restora-Client', 'customer');

const logoutCustomer = (cookie: string) =>
  request(app).post('/api/auth/logout').set('Cookie', cookie).set('X-Restora-Client', 'customer');

const adminLogin = (body: Record<string, unknown>) => request(app).post('/api/auth/admin/login').send(body);
const kitchenLogin = (body: Record<string, unknown>) => request(app).post('/api/auth/kitchen/login').send(body);
const refreshAs = (client: string, cookie: string) =>
  request(app).post('/api/auth/refresh').set('Cookie', cookie).set('X-Restora-Client', client);
const logoutAs = (client: string, cookie: string) =>
  request(app).post('/api/auth/logout').set('Cookie', cookie).set('X-Restora-Client', client);

const STAFF_PASSWORD = 'CorrectHorse9Battery';

async function createStaff(role: 'admin' | 'kitchen') {
  const email = uniqueEmail(role);
  await User.create({
    name: role === 'admin' ? 'Test Administrator' : 'Test Kitchen',
    email,
    passwordHash: await hashPassword(STAFF_PASSWORD),
    role,
  });
  return { email, password: STAFF_PASSWORD };
}

const me = (accessToken: string) => request(app).get('/api/auth/me').set('Authorization', `Bearer ${accessToken}`);

async function registerAndLogin() {
  const payload = customerPayload();
  await register(payload).expect(201);
  const login = await customerLogin({ email: payload.email, password: payload.password }).expect(200);
  return { payload, login };
}

beforeAll(async () => {
  await connectDatabase(databaseUri);
  await mongoose.connection.dropDatabase();
  // The app connects with autoIndex disabled; production applies these indexes
  // through migrations, so the test database must create them explicitly.
  await Promise.all([User.createIndexes(), Customer.createIndexes(), RefreshToken.createIndexes()]);
});

afterAll(async () => {
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
  }
  await disconnectDatabase();
});

beforeEach(() => {
  // A fresh app per test also resets the in-memory rate-limit stores, so the
  // auth suite is not throttled while it exercises repeated sign-in flows.
  app = createApp(config);
});

describe('registration and login', () => {
  it('registers a customer (201) and logs in (200) with a cookie and access token', async () => {
    const payload = customerPayload();

    const registered = await register(payload).expect(201);
    expect(registered.body.user).toMatchObject({
      accountType: 'customer',
      name: payload.name,
      email: payload.email,
      phone: null,
      role: 'customer',
    });
    expect(registered.body.user.id).toMatch(/^[a-f\d]{24}$/i);
    expect(registered.headers['set-cookie']).toBeUndefined();

    const login = await customerLogin({ email: payload.email, password: payload.password }).expect(200);
    expect(login.body.user).toMatchObject({
      id: registered.body.user.id,
      accountType: 'customer',
      email: payload.email,
      role: 'customer',
    });

    const token = login.body.accessToken as string;
    expect(typeof token).toBe('string');
    const claims = decodeAccessToken(token);
    expect(claims.sub).toBe(registered.body.user.id);
    expect(claims.act).toBe('customer');
    expect(claims.sid).toMatch(/^[a-f\d]{24}$/i);
    expect(claims.exp - claims.iat).toBe(15 * 60);

    const cookie = setCookie(login, 'tt_refresh_customer');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Path=/api/auth');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookieValue(login, 'tt_refresh_customer')).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('rejects a duplicate customer email with 409 EMAIL_IN_USE', async () => {
    const payload = customerPayload();
    await register(payload).expect(201);

    const duplicate = await register(payload).expect(409);
    expect(duplicate.body).toEqual({ error: 'EMAIL_IN_USE' });
  });

  it('rejects customer registration when the email already belongs to a staff account', async () => {
    const email = uniqueEmail('staff');
    await User.create({
      name: 'Existing Admin',
      email,
      passwordHash: await hashPassword('CorrectHorse9Battery'),
      role: 'admin',
    });

    const duplicate = await register(customerPayload({ email })).expect(409);
    expect(duplicate.body).toEqual({ error: 'EMAIL_IN_USE' });
  });

  it('rejects a wrong password and an unknown account with the same 401 response', async () => {
    const { payload } = await registerAndLogin();

    const wrongPassword = await customerLogin({ email: payload.email, password: 'WrongHorse9Battery' }).expect(401);
    expect(wrongPassword.body).toEqual({ error: 'INVALID_CREDENTIALS' });
    expect(wrongPassword.headers['set-cookie']).toBeUndefined();

    const unknownAccount = await customerLogin({
      email: uniqueEmail('missing'),
      password: 'WrongHorse9Battery',
    }).expect(401);
    expect(unknownAccount.body).toEqual({ error: 'INVALID_CREDENTIALS' });
    expect(unknownAccount.headers['set-cookie']).toBeUndefined();
  });

  it('rejects a weak password at registration with 400 INVALID_INPUT', async () => {
    const response = await register(customerPayload({ password: 'short' })).expect(400);

    expect(response.body).toEqual({ error: 'INVALID_INPUT', fields: expect.arrayContaining(['password']) });
  });
});

describe('per-client refresh cookies', () => {
  it('sets the admin and kitchen cookies on their own login endpoints', async () => {
    const admin = await createStaff('admin');
    const kitchen = await createStaff('kitchen');

    const adminSession = await adminLogin(admin).expect(200);
    const adminCookie = setCookie(adminSession, 'tt_refresh_admin');
    expect(adminCookie).toContain('HttpOnly');
    expect(adminCookie).toContain('Path=/api/auth');
    expect(adminCookie).toContain('SameSite=Lax');
    expect(cookieValue(adminSession, 'tt_refresh_admin')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(setCookie.bind(null, adminSession, 'tt_refresh_kitchen')).toThrow();

    const kitchenSession = await kitchenLogin(kitchen).expect(200);
    const kitchenCookie = setCookie(kitchenSession, 'tt_refresh_kitchen');
    expect(kitchenCookie).toContain('HttpOnly');
    expect(kitchenCookie).toContain('Path=/api/auth');
    expect(kitchenCookie).toContain('SameSite=Lax');
    expect(cookieValue(kitchenSession, 'tt_refresh_kitchen')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(setCookie.bind(null, kitchenSession, 'tt_refresh_admin')).toThrow();
  });

  it('keeps admin and kitchen sessions separate when both cookies are sent', async () => {
    const admin = await createStaff('admin');
    const kitchen = await createStaff('kitchen');
    const adminSession = await adminLogin(admin).expect(200);
    const kitchenSession = await kitchenLogin(kitchen).expect(200);
    const bothCookies = `${cookiePair(adminSession, 'tt_refresh_admin')}; ${cookiePair(
      kitchenSession,
      'tt_refresh_kitchen',
    )}`;

    const refreshedAdmin = await refreshAs('admin', bothCookies).expect(200);
    expect(refreshedAdmin.body.user).toMatchObject({ accountType: 'staff', role: 'admin', email: admin.email });
    expect(cookieValue(refreshedAdmin, 'tt_refresh_admin')).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const refreshedKitchen = await refreshAs('kitchen', bothCookies).expect(200);
    expect(refreshedKitchen.body.user).toMatchObject({
      accountType: 'staff',
      role: 'kitchen',
      email: kitchen.email,
    });
    expect(cookieValue(refreshedKitchen, 'tt_refresh_kitchen')).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('rejects a refresh when the header selects a cookie the client does not hold', async () => {
    const admin = await createStaff('admin');
    const adminSession = await adminLogin(admin).expect(200);
    const adminCookie = cookiePair(adminSession, 'tt_refresh_admin');

    const wrongClient = await refreshAs('kitchen', adminCookie).expect(401);
    expect(wrongClient.body).toEqual({ error: 'AUTHENTICATION_REQUIRED' });
  });

  it('clears only the selected client cookie on logout', async () => {
    const admin = await createStaff('admin');
    const kitchen = await createStaff('kitchen');
    const adminSession = await adminLogin(admin).expect(200);
    const kitchenSession = await kitchenLogin(kitchen).expect(200);
    const bothCookies = `${cookiePair(adminSession, 'tt_refresh_admin')}; ${cookiePair(
      kitchenSession,
      'tt_refresh_kitchen',
    )}`;

    const logout = await logoutAs('admin', bothCookies).expect(204);
    expect(setCookie(logout, 'tt_refresh_admin')).toMatch(/^tt_refresh_admin=;/);
    expect(setCookie.bind(null, logout, 'tt_refresh_kitchen')).toThrow();

    // The admin session is revoked, but the kitchen cookie still refreshes.
    await refreshAs('admin', bothCookies).expect(401);
    const kitchenRefresh = await refreshAs('kitchen', bothCookies).expect(200);
    expect(kitchenRefresh.body.user.role).toBe('kitchen');
  });
});

describe('refresh token rotation', () => {
  it('rotates the refresh cookie and rejects the superseded token', async () => {
    const { payload, login } = await registerAndLogin();
    const firstCookie = cookiePair(login, 'tt_refresh_customer');
    const firstToken = cookieValue(login, 'tt_refresh_customer');

    const refreshed = await refreshCustomer(firstCookie).expect(200);
    expect(refreshed.body.user).toMatchObject({ accountType: 'customer', email: payload.email });
    // The JWT payload is deterministic within the same second, so the token
    // may be byte-identical; the rotated refresh cookie is the real evidence.
    expect(decodeAccessToken(refreshed.body.accessToken as string).sub).toBe(login.body.user.id);
    expect(cookieValue(refreshed, 'tt_refresh_customer')).not.toBe(firstToken);

    const replay = await refreshCustomer(firstCookie).expect(401);
    expect(replay.body).toEqual({ error: 'AUTHENTICATION_REQUIRED' });

    // Within the 30 second grace window the family survives, so the newest
    // cookie still works after a concurrent-refresh replay.
    await refreshCustomer(cookiePair(refreshed, 'tt_refresh_customer')).expect(200);
  });

  it('revokes the whole session family when a rotated token is replayed after the grace window', async () => {
    const { login } = await registerAndLogin();
    const firstCookie = cookiePair(login, 'tt_refresh_customer');
    const firstToken = cookieValue(login, 'tt_refresh_customer');

    const refreshed = await refreshCustomer(firstCookie).expect(200);
    const secondCookie = cookiePair(refreshed, 'tt_refresh_customer');
    const secondAccessToken = refreshed.body.accessToken as string;

    const tokenHash = createHash('sha256').update(firstToken).digest('hex');
    const backdated = await RefreshToken.updateOne(
      { tokenHash },
      { $set: { revokedAt: new Date(Date.now() - 60_000) } },
    );
    expect(backdated.matchedCount).toBe(1);

    const replay = await refreshCustomer(firstCookie).expect(401);
    expect(replay.body).toEqual({ error: 'AUTHENTICATION_REQUIRED' });

    await refreshCustomer(secondCookie).expect(401);
    await me(secondAccessToken).expect(401);
  });
});

describe('logout revocation', () => {
  it('clears the cookie, revokes the session, and invalidates the access token', async () => {
    const { login } = await registerAndLogin();
    const cookie = cookiePair(login, 'tt_refresh_customer');
    const accessToken = login.body.accessToken as string;

    await me(accessToken).expect(200);

    const logout = await logoutCustomer(cookie).expect(204);
    expect(setCookie(logout, 'tt_refresh_customer')).toMatch(/^tt_refresh_customer=;/);

    const afterLogout = await me(accessToken).expect(401);
    expect(afterLogout.body).toEqual({ error: 'AUTHENTICATION_REQUIRED' });

    const refreshAfterLogout = await refreshCustomer(cookie).expect(401);
    expect(refreshAfterLogout.body).toEqual({ error: 'AUTHENTICATION_REQUIRED' });
  });
});
