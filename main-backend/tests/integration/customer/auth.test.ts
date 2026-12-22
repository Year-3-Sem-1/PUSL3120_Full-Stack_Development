import { createHash } from 'node:crypto';
import request from 'supertest';
import { Customer, RefreshToken, User } from '../../../src/model/index.js';
import { hashPassword } from '../../../src/utils/password.js';
import { uniqueEmail } from '../../helpers/accounts.js';
import { app, setUpTestApp } from '../../helpers/app.js';
import { cookiePair, cookieValue, logoutAs, refreshAs, setCookie } from '../../helpers/cookies.js';

setUpTestApp('cust_auth', [User, Customer, RefreshToken]);

function customerPayload(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Nimal Perera',
    email: uniqueEmail('customer'),
    password: 'CorrectHorse9Battery',
    ...overrides,
  };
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

const refreshCustomer = (cookie: string) => refreshAs('customer', cookie);
const logoutCustomer = (cookie: string) => logoutAs('customer', cookie);

const me = (accessToken: string) => request(app).get('/api/auth/me').set('Authorization', `Bearer ${accessToken}`);

async function registerAndLogin() {
  const payload = customerPayload();
  await register(payload).expect(201);
  const login = await customerLogin({ email: payload.email, password: payload.password }).expect(200);
  return { payload, login };
}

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
