import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import mongoose, { Types } from 'mongoose';
import type { AppConfig } from '../config/env.js';
import { Customer, User, type CustomerData, type Role, type StaffRole, type UserData } from '../model/accounts.js';
import { accountTypes, RefreshToken, type AccountType } from '../model/refresh-token.js';
import { HttpError, isDuplicateKey } from '../utils/http-error.js';
import { hashPassword, verifyPassword } from '../utils/password.js';

const issuer = 'Restora';
const audience = 'Restora-api';
const accessLifetimeSeconds = 15 * 60;
const refreshLifetimeMs = 7 * 24 * 60 * 60_000;
const refreshPattern = /^[A-Za-z0-9_-]{43}$/;
// Tolerate concurrent refreshes from the same browser before treating a
// rotated-token replay as compromise and revoking the whole session family.
const reuseGraceMs = 30_000;

const newToken = () => randomBytes(32).toString('base64url');
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const authError = () => new HttpError(401, 'AUTHENTICATION_REQUIRED');

type SessionMetadata = { userAgent?: string | null; ipAddress?: string | null };

export interface PublicUser {
  id: string;
  accountType: AccountType;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
}

function activeSession(
  accountType: AccountType,
  accountId: Types.ObjectId | string,
  sessionId: Types.ObjectId | string,
  now: Date,
) {
  return {
    accountType,
    accountId,
    revokedAt: null,
    expiresAt: { $gt: now },
    $or: [{ sessionId }, { _id: sessionId, sessionId: null }],
  };
}

export function publicStaffUser(
  user: Pick<UserData, 'name' | 'email' | 'phone' | 'role'> & { _id: { toString(): string } },
): PublicUser {
  return {
    id: user._id.toString(),
    accountType: 'staff',
    name: user.name,
    email: user.email,
    phone: user.phone ?? null,
    role: user.role,
  };
}

export function publicCustomerUser(
  customer: Pick<CustomerData, 'name' | 'email' | 'phone'> & { _id: { toString(): string } },
): PublicUser {
  return {
    id: customer._id.toString(),
    accountType: 'customer',
    name: customer.name,
    email: customer.email,
    phone: customer.phone ?? null,
    role: 'customer',
  };
}

export async function createCustomerAccount(input: {
  name: string;
  email: string;
  phone?: string | null;
  password: string;
}) {
  const existingStaff = await User.exists({ email: input.email }).exec();
  if (existingStaff) throw new HttpError(409, 'EMAIL_IN_USE');

  const passwordHash = await hashPassword(input.password);
  try {
    const customer = await Customer.create({
      name: input.name,
      email: input.email,
      phone: input.phone ?? null,
      passwordHash,
    });
    return publicCustomerUser(customer);
  } catch (error) {
    if (isDuplicateKey(error)) throw new HttpError(409, 'EMAIL_IN_USE');
    throw error;
  }
}

export async function createStaffAccount(
  input: { name: string; email: string; phone?: string | null; password: string },
  role: StaffRole,
) {
  const existingCustomer = await Customer.exists({ email: input.email }).exec();
  if (existingCustomer) throw new HttpError(409, 'EMAIL_IN_USE');
  const passwordHash = await hashPassword(input.password);
  try {
    const user = await User.create({
      name: input.name,
      email: input.email,
      phone: input.phone ?? null,
      passwordHash,
      role,
    });
    return publicStaffUser(user);
  } catch (error) {
    if (isDuplicateKey(error)) throw new HttpError(409, 'EMAIL_IN_USE');
    throw error;
  }
}

async function findActiveAccountForLogin(email: string, scope?: AccountType, roles?: readonly StaffRole[]) {
  if (scope === 'staff') {
    const user = await User.findOne({ email, disabledAt: null, ...(roles ? { role: { $in: roles } } : {}) })
      .select('+passwordHash')
      .exec();
    return user
      ? {
          accountType: 'staff' as const,
          passwordHash: user.passwordHash,
          publicUser: publicStaffUser(user),
          id: user._id,
        }
      : null;
  }
  if (scope === 'customer') {
    const customer = await Customer.findOne({ email, disabledAt: null }).select('+passwordHash').exec();
    return customer
      ? {
          accountType: 'customer' as const,
          passwordHash: customer.passwordHash,
          publicUser: publicCustomerUser(customer),
          id: customer._id,
        }
      : null;
  }
  const user = await User.findOne({ email, disabledAt: null }).select('+passwordHash').exec();
  if (user) {
    return {
      accountType: 'staff' as const,
      passwordHash: user.passwordHash,
      publicUser: publicStaffUser(user),
      id: user._id,
    };
  }
  const customer = await Customer.findOne({ email, disabledAt: null }).select('+passwordHash').exec();
  if (customer) {
    return {
      accountType: 'customer' as const,
      passwordHash: customer.passwordHash,
      publicUser: publicCustomerUser(customer),
      id: customer._id,
    };
  }
  return null;
}

async function findActiveAccountById(
  accountType: AccountType,
  accountId: Types.ObjectId | string,
  session?: mongoose.ClientSession,
): Promise<PublicUser | null> {
  if (accountType === 'staff') {
    const query = User.findOne({ _id: accountId, disabledAt: null });
    if (session) query.session(session);
    const user = await query.exec();
    return user ? publicStaffUser(user) : null;
  }
  const query = Customer.findOne({ _id: accountId, disabledAt: null });
  if (session) query.session(session);
  const customer = await query.exec();
  return customer ? publicCustomerUser(customer) : null;
}

export function createAuthService(config: Pick<AppConfig, 'jwtSecret'>) {
  function signAccess(accountId: string, accountType: AccountType, sessionId: string) {
    return jwt.sign({ sid: sessionId, act: accountType }, config.jwtSecret, {
      algorithm: 'HS256',
      issuer,
      audience,
      subject: accountId,
      expiresIn: accessLifetimeSeconds,
    });
  }

  function readAccess(token: string) {
    try {
      const claims = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'], issuer, audience });
      if (
        typeof claims !== 'object' ||
        typeof claims.sub !== 'string' ||
        typeof claims.sid !== 'string' ||
        typeof claims.act !== 'string' ||
        typeof claims.exp !== 'number' ||
        !accountTypes.includes(claims.act as AccountType) ||
        !mongoose.isObjectIdOrHexString(claims.sub) ||
        !mongoose.isObjectIdOrHexString(claims.sid)
      )
        throw authError();
      return { accountId: claims.sub, accountType: claims.act as AccountType, sessionId: claims.sid };
    } catch {
      throw authError();
    }
  }

  return {
    async login(
      email: string,
      password: string,
      metadata: SessionMetadata,
      scope?: AccountType,
      roles?: readonly StaffRole[],
    ) {
      const account = await findActiveAccountForLogin(email, scope, roles);
      const valid = await verifyPassword(password, account?.passwordHash);
      if (!account || !valid) throw new HttpError(401, 'INVALID_CREDENTIALS');

      const now = new Date();
      const refreshToken = newToken();
      const sessionId = new Types.ObjectId();
      const session = await RefreshToken.create({
        _id: sessionId,
        sessionId,
        accountType: account.accountType,
        accountId: account.id,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(now.getTime() + refreshLifetimeMs),
        ...metadata,
      });

      return {
        user: account.publicUser,
        accessToken: signAccess(account.publicUser.id, account.accountType, session.id),
        refreshToken,
        expiresAt: session.expiresAt,
      };
    },

    async refresh(presented: unknown, metadata: SessionMetadata) {
      if (typeof presented !== 'string' || !refreshPattern.test(presented)) throw authError();
      const refreshToken = newToken();
      const tokenHash = hashToken(presented);
      const replacementHash = hashToken(refreshToken);

      const rotated = await mongoose.connection.transaction(async (transaction) => {
        const now = new Date();
        const previous = await RefreshToken.findOneAndUpdate(
          { tokenHash, revokedAt: null, expiresAt: { $gt: now } },
          { $set: { revokedAt: now, replacedByTokenHash: replacementHash }, $inc: { __v: 1 } },
          { returnDocument: 'before', session: transaction, runValidators: true },
        ).exec();

        if (!previous) {
          // A rotated token has been presented again. Outside a short grace
          // window this indicates a replayed token, so revoke the session
          // family. Inside the window it is probably a concurrent refresh
          // from another tab whose request lost the rotation race.
          const reused = await RefreshToken.findOne({ tokenHash }).session(transaction).exec();
          if (reused?.revokedAt && now.getTime() - reused.revokedAt.getTime() > reuseGraceMs) {
            await RefreshToken.updateMany(
              {
                accountType: reused.accountType,
                accountId: reused.accountId,
                sessionId: reused.sessionId ?? reused._id,
                revokedAt: null,
              },
              { $set: { revokedAt: now }, $inc: { __v: 1 } },
              { session: transaction },
            ).exec();
          }
          return { rejected: true as const };
        }

        const user = await findActiveAccountById(previous.accountType, previous.accountId, transaction);
        if (!user) throw authError();

        const sessionId = previous.sessionId ?? previous._id;
        await new RefreshToken({
          sessionId,
          accountType: previous.accountType,
          accountId: previous.accountId,
          tokenHash: replacementHash,
          expiresAt: previous.expiresAt,
          ...metadata,
        }).save({ session: transaction });

        return {
          rejected: false as const,
          user,
          accountType: previous.accountType,
          sessionId,
          expiresAt: previous.expiresAt,
        };
      });

      if (rotated.rejected) throw authError();
      return {
        user: rotated.user,
        accessToken: signAccess(rotated.user.id, rotated.accountType, rotated.sessionId.toHexString()),
        refreshToken,
        expiresAt: rotated.expiresAt,
      };
    },

    async logout(presented: unknown) {
      if (typeof presented !== 'string' || !refreshPattern.test(presented)) return;
      const tokenHash = hashToken(presented);
      await mongoose.connection.transaction(async (transaction) => {
        const now = new Date();
        const token = await RefreshToken.findOne({ tokenHash, expiresAt: { $gt: now } })
          .session(transaction)
          .exec();
        if (!token) return;
        await RefreshToken.updateOne(
          activeSession(token.accountType, token.accountId, token.sessionId ?? token._id, now),
          { $set: { revokedAt: now }, $inc: { __v: 1 } },
          { session: transaction },
        ).exec();
      });
    },

    async authenticate(token: string) {
      const { accountId, accountType, sessionId } = readAccess(token);
      const [session, user] = await Promise.all([
        RefreshToken.exists(activeSession(accountType, accountId, sessionId, new Date())).exec(),
        findActiveAccountById(accountType, accountId),
      ]);
      if (!session || !user) throw authError();
      return user;
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
