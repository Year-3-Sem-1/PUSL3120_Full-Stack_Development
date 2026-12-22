import request from 'supertest';
import { app } from './app.js';

type HttpResponse = { headers: Record<string, string | string[] | undefined> };

export function setCookie(response: HttpResponse, name: string) {
  const raw = response.headers['set-cookie'];
  const cookies = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  const cookie = cookies.find((value) => value.startsWith(`${name}=`));
  if (!cookie) throw new Error(`Expected a ${name} cookie, received: ${cookies.join(' | ') || 'none'}`);
  return cookie;
}

export function cookiePair(response: HttpResponse, name: string) {
  return setCookie(response, name).split(';', 1)[0];
}

export function cookieValue(response: HttpResponse, name: string) {
  return cookiePair(response, name).slice(name.length + 1);
}

export const refreshAs = (client: string, cookie: string) =>
  request(app).post('/api/auth/refresh').set('Cookie', cookie).set('X-Restora-Client', client);
export const logoutAs = (client: string, cookie: string) =>
  request(app).post('/api/auth/logout').set('Cookie', cookie).set('X-Restora-Client', client);
