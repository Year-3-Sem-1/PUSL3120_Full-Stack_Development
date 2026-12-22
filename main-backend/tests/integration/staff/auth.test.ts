import request from 'supertest';
import { Customer, RefreshToken, User } from '../../../src/model/index.js';
import { createStaff } from '../../helpers/accounts.js';
import { app, setUpTestApp } from '../../helpers/app.js';
import { cookiePair, cookieValue, logoutAs, refreshAs, setCookie } from '../../helpers/cookies.js';

setUpTestApp('staff_auth', [User, Customer, RefreshToken]);

const adminLogin = (body: Record<string, unknown>) => request(app).post('/api/auth/admin/login').send(body);
const kitchenLogin = (body: Record<string, unknown>) => request(app).post('/api/auth/kitchen/login').send(body);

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
