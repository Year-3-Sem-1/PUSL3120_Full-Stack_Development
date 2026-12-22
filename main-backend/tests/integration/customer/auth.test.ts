import { createHash } from 'node:crypto';
import request from 'supertest';
import { Customer, RefreshToken, User } from '../../../src/model/index.js';
import { hashPassword } from '../../../src/utils/password.js';
import { uniqueEmail } from '../../helpers/accounts.js';
import { app, setUpTestApp } from '../../helpers/app.js';
import { cookiePair, cookieValue, logoutAs, refreshAs, setCookie } from '../../helpers/cookies.js';
import { latestOtpFor, mailFailures, sentEmails } from '../../helpers/mail.js';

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

const verifyOtp = (body: Record<string, unknown>) => request(app).post('/api/auth/customer/verify-otp').send(body);

const resendOtp = (email: string) => request(app).post('/api/auth/customer/resend-otp').send({ email });

const customerLogin = (body: Record<string, unknown>) => request(app).post('/api/auth/customer/login').send(body);

const refreshCustomer = (cookie: string) => refreshAs('customer', cookie);
const logoutCustomer = (cookie: string) => logoutAs('customer', cookie);

const me = (accessToken: string) => request(app).get('/api/auth/me').set('Authorization', `Bearer ${accessToken}`);

async function registerAndLogin() {
  const payload = customerPayload();
  await register(payload).expect(201);
  const otp = latestOtpFor(payload.email);
  await verifyOtp({ email: payload.email, otp }).expect(200);
  const login = await customerLogin({ email: payload.email, password: payload.password }).expect(200);
  return { payload, login };
}

describe('registration and login', () => {
  it('registers a customer (201), verifies the email OTP, then logs in (200)', async () => {
    const payload = customerPayload();

    const registered = await register(payload).expect(201);
    expect(registered.body).toMatchObject({
      requiresVerification: true,
      user: {
        accountType: 'customer',
        name: payload.name,
        email: payload.email,
        phone: null,
        role: 'customer',
      },
    });
    expect(registered.body.user.id).toMatch(/^[a-f\d]{24}$/i);
    expect(registered.headers['set-cookie']).toBeUndefined();

    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0]).toMatchObject({
      mode: 'required',
      message: { to: payload.email, subject: 'Your Restora verification code' },
    });

    const blocked = await customerLogin({ email: payload.email, password: payload.password }).expect(403);
    expect(blocked.body).toEqual({ error: 'EMAIL_NOT_VERIFIED' });
    expect(blocked.headers['set-cookie']).toBeUndefined();

    const otp = latestOtpFor(payload.email);
    const verified = await verifyOtp({ email: payload.email, otp }).expect(200);
    expect(verified.body.user).toMatchObject({
      id: registered.body.user.id,
      accountType: 'customer',
      email: payload.email,
      role: 'customer',
    });
    expect(verified.headers['set-cookie']).toBeUndefined();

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
    expect(sentEmails).toHaveLength(1);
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
    expect(sentEmails).toHaveLength(0);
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
    expect(sentEmails).toHaveLength(0);
  });
});

describe('email verification otp', () => {
  it('keeps the valid code usable after one incorrect guess', async () => {
    const payload = customerPayload();
    await register(payload).expect(201);
    const otp = latestOtpFor(payload.email);
    const wrongOtp = otp === '000000' ? '111111' : '000000';

    const invalid = await verifyOtp({ email: payload.email, otp: wrongOtp }).expect(400);
    expect(invalid.body).toEqual({ error: 'INVALID_OTP' });

    await verifyOtp({ email: payload.email, otp }).expect(200);
  });

  it('rejects an expired code with 400 OTP_EXPIRED', async () => {
    const payload = customerPayload();
    await register(payload).expect(201);
    const otp = latestOtpFor(payload.email);

    await Customer.updateOne(
      { email: payload.email },
      { $set: { verificationOtpExpiresAt: new Date(Date.now() - 1_000) } },
    ).exec();

    const expired = await verifyOtp({ email: payload.email, otp }).expect(400);
    expect(expired.body).toEqual({ error: 'OTP_EXPIRED' });
  });

  it('locks verification after five incorrect attempts', async () => {
    const payload = customerPayload();
    await register(payload).expect(201);
    const otp = latestOtpFor(payload.email);
    const wrongOtp = otp === '000000' ? '111111' : '000000';

    for (let attempt = 1; attempt < 5; attempt += 1) {
      const invalid = await verifyOtp({ email: payload.email, otp: wrongOtp }).expect(400);
      expect(invalid.body).toEqual({ error: 'INVALID_OTP' });
    }

    const exhausted = await verifyOtp({ email: payload.email, otp: wrongOtp }).expect(429);
    expect(exhausted.body).toEqual({ error: 'OTP_ATTEMPTS_EXCEEDED' });

    const correctAfterLock = await verifyOtp({ email: payload.email, otp }).expect(429);
    expect(correctAfterLock.body).toEqual({ error: 'OTP_ATTEMPTS_EXCEEDED' });
  });

  it('resends a new code after the cooldown and invalidates the previous code', async () => {
    const payload = customerPayload();
    await register(payload).expect(201);
    const firstOtp = latestOtpFor(payload.email);

    const tooSoon = await resendOtp(payload.email).expect(429);
    expect(tooSoon.body).toEqual({ error: 'OTP_RESEND_TOO_SOON' });
    expect(sentEmails).toHaveLength(1);

    await Customer.updateOne(
      { email: payload.email },
      { $set: { verificationOtpLastSentAt: new Date(Date.now() - 61_000) } },
    ).exec();

    const resent = await resendOtp(payload.email).expect(202);
    expect(resent.body).toEqual({ status: 'sent' });
    expect(sentEmails).toHaveLength(2);
    const secondOtp = latestOtpFor(payload.email);

    if (firstOtp !== secondOtp) {
      const stale = await verifyOtp({ email: payload.email, otp: firstOtp }).expect(400);
      expect(stale.body).toEqual({ error: 'INVALID_OTP' });
    }
    await verifyOtp({ email: payload.email, otp: secondOtp }).expect(200);
  });

  it('acknowledges resend for unknown or already verified emails without sending mail', async () => {
    const unknown = await resendOtp(uniqueEmail('unknown')).expect(202);
    expect(unknown.body).toEqual({ status: 'sent' });
    expect(sentEmails).toHaveLength(0);

    const payload = customerPayload();
    await register(payload).expect(201);
    await verifyOtp({ email: payload.email, otp: latestOtpFor(payload.email) }).expect(200);

    const verified = await resendOtp(payload.email).expect(202);
    expect(verified.body).toEqual({ status: 'sent' });
    expect(sentEmails).toHaveLength(1);
  });

  it('returns 503 EMAIL_DELIVERY_FAILED and removes the account when signup email fails', async () => {
    const payload = customerPayload();
    mailFailures.required = true;

    const failed = await register(payload).expect(503);
    expect(failed.body).toEqual({ error: 'EMAIL_DELIVERY_FAILED' });
    expect(await Customer.findOne({ email: payload.email }).exec()).toBeNull();

    mailFailures.required = false;
    await register(payload).expect(201);
    expect(sentEmails).toHaveLength(1);
  });

  it('returns 503 on resend failure and allows an immediate retry', async () => {
    const payload = customerPayload();
    await register(payload).expect(201);
    await Customer.updateOne(
      { email: payload.email },
      { $set: { verificationOtpLastSentAt: new Date(Date.now() - 61_000) } },
    ).exec();
    mailFailures.required = true;

    const failed = await resendOtp(payload.email).expect(503);
    expect(failed.body).toEqual({ error: 'EMAIL_DELIVERY_FAILED' });

    mailFailures.required = false;
    await resendOtp(payload.email).expect(202);
    expect(sentEmails).toHaveLength(2);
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
