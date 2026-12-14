import type { Request, RequestHandler } from 'express';
import type { AuthService, PublicUser } from '../services/auth.js';
import { HttpError } from '../utils/http-error.js';

declare module 'express-serve-static-core' {
  interface Request {
    authUser?: PublicUser;
  }
}

export const requireAuth =
  (auth: AuthService): RequestHandler =>
  async (request, _response, next) => {
    const match = /^Bearer (\S+)$/i.exec(request.get('authorization') ?? '');
    if (!match) throw new HttpError(401, 'AUTHENTICATION_REQUIRED');
    request.authUser = await auth.authenticate(match[1]);
    next();
  };

export function currentUser(request: Request): PublicUser {
  if (!request.authUser) throw new HttpError(401, 'AUTHENTICATION_REQUIRED');
  return request.authUser;
}
