import type { RequestHandler } from 'express';
import type { Role } from '../model/accounts.js';
import { HttpError } from '../utils/http-error.js';
import { currentUser } from './authentication.js';

export const requireRoles =
  (...roles: Role[]): RequestHandler =>
  (request, _response, next) => {
    if (!roles.includes(currentUser(request).role)) throw new HttpError(403, 'FORBIDDEN');
    next();
  };
