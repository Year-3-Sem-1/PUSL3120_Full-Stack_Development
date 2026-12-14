import mongoose, { Types, type ClientSession, type Model } from 'mongoose';
import { Customer, User, type CustomerData, type StaffRole, type UserData } from '../model/accounts.js';
import { RefreshToken, type AccountType } from '../model/refresh-token.js';
import { HttpError, isDuplicateKey } from '../utils/http-error.js';
import { hashPassword } from '../utils/password.js';

type StaffRecord = Pick<UserData, 'name' | 'email' | 'phone' | 'role' | 'disabledAt' | 'createdAt' | 'updatedAt'> & {
  _id: { toString(): string };
};

type CustomerRecord = Pick<
  CustomerData,
  'name' | 'email' | 'phone' | 'noShowCount' | 'disabledAt' | 'createdAt' | 'updatedAt'
> & { _id: { toString(): string } };

export function adminStaffUser(user: StaffRecord) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    phone: user.phone ?? null,
    role: user.role,
    disabledAt: user.disabledAt ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function adminCustomer(customer: CustomerRecord) {
  return {
    id: customer._id.toString(),
    name: customer.name,
    email: customer.email,
    phone: customer.phone ?? null,
    noShowCount: customer.noShowCount,
    disabledAt: customer.disabledAt ?? null,
    createdAt: customer.createdAt,
    updatedAt: customer.updatedAt,
  };
}

function assertObjectId(id: string) {
  if (!mongoose.isObjectIdOrHexString(id)) throw new HttpError(400, 'INVALID_ID');
}

// bypass the self-protection checks by uppercasing their own account ID.
function sameAccountId(left: string, right: string) {
  return new Types.ObjectId(left).equals(right);
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildListFilter(input: { status: 'active' | 'disabled' | 'all'; search?: string; role?: StaffRole }) {
  const filter: Record<string, unknown> = {};
  if (input.role) filter.role = input.role;
  if (input.status === 'active') filter.disabledAt = null;
  else if (input.status === 'disabled') filter.disabledAt = { $ne: null };

  if (input.search) {
    const pattern = new RegExp(escapeRegex(input.search), 'i');
    filter.$or = [{ name: pattern }, { email: pattern }];
  }
  return filter;
}

async function revokeAllSessions(accountType: AccountType, accountId: string, session?: ClientSession) {
  const now = new Date();
  const result = await RefreshToken.updateMany(
    { accountType, accountId, revokedAt: null, expiresAt: { $gt: now } },
    { $set: { revokedAt: now }, $inc: { __v: 1 } },
    session ? { session } : undefined,
  ).exec();
  return result.modifiedCount;
}

async function listSessionsForAccount(accountType: AccountType, accountId: string, model: Model<never>) {
  assertObjectId(accountId);
  const exists = await model.exists({ _id: accountId }).exec();
  if (!exists) throw new HttpError(404, 'USER_NOT_FOUND');

  const now = new Date();
  const sessions = await RefreshToken.find({
    accountType,
    accountId,
    revokedAt: null,
    expiresAt: { $gt: now },
  })
    .sort({ createdAt: -1 })
    .exec();

  return sessions.map((session) => ({
    id: (session.sessionId ?? session._id).toString(),
    userAgent: session.userAgent ?? null,
    ipAddress: session.ipAddress ?? null,
    createdAt: session.createdAt,
    expiresAt: session.expiresAt,
  }));
}

async function revokeSessionsForAccount(accountType: AccountType, accountId: string, model: Model<never>) {
  assertObjectId(accountId);
  const exists = await model.exists({ _id: accountId }).exec();
  if (!exists) throw new HttpError(404, 'USER_NOT_FOUND');

  const revokedCount = await revokeAllSessions(accountType, accountId);
  return { revokedCount };
}

export interface ListStaffInput {
  role?: StaffRole;
  status: 'active' | 'disabled' | 'all';
  search?: string;
  page: number;
  limit: number;
}

export async function listStaff(input: ListStaffInput) {
  const filter = buildListFilter(input);
  const skip = (input.page - 1) * input.limit;
  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(input.limit).exec(),
    User.countDocuments(filter).exec(),
  ]);

  return {
    users: users.map(adminStaffUser),
    pagination: {
      page: input.page,
      limit: input.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / input.limit)),
    },
  };
}

export async function getStaffById(userId: string) {
  assertObjectId(userId);
  const user = await User.findById(userId).exec();
  if (!user) throw new HttpError(404, 'USER_NOT_FOUND');
  return adminStaffUser(user);
}

export interface UpdateStaffInput {
  name?: string;
  email?: string;
  phone?: string | null;
  role?: StaffRole;
  password?: string;
}

export async function updateStaff(userId: string, actorId: string, input: UpdateStaffInput) {
  assertObjectId(userId);
  if (sameAccountId(userId, actorId) && input.role !== undefined && input.role !== 'admin') {
    throw new HttpError(400, 'CANNOT_DEMOTE_SELF');
  }

  if (input.email !== undefined) {
    const existingCustomer = await Customer.exists({ email: input.email }).exec();
    if (existingCustomer) throw new HttpError(409, 'EMAIL_IN_USE');
  }

  const updates: Record<string, unknown> = {};
  if (input.name !== undefined) updates.name = input.name;
  if (input.email !== undefined) updates.email = input.email;
  if (input.phone !== undefined) updates.phone = input.phone;
  if (input.role !== undefined) updates.role = input.role;
  if (input.password !== undefined) updates.passwordHash = await hashPassword(input.password);

  try {
    const user = await mongoose.connection.transaction(async (transaction) => {
      const updated = await User.findByIdAndUpdate(
        userId,
        { $set: updates, $inc: { __v: 1 } },
        { returnDocument: 'after', runValidators: true, session: transaction },
      ).exec();
      if (!updated) throw new HttpError(404, 'USER_NOT_FOUND');

      if (input.password !== undefined || input.role !== undefined) {
        await revokeAllSessions('staff', userId, transaction);
      }
      return updated;
    });
    return adminStaffUser(user);
  } catch (error) {
    if (isDuplicateKey(error)) throw new HttpError(409, 'EMAIL_IN_USE');
    throw error;
  }
}

export async function setStaffDisabled(userId: string, actorId: string, disabled: boolean) {
  assertObjectId(userId);
  if (sameAccountId(userId, actorId) && disabled) {
    throw new HttpError(400, 'CANNOT_DISABLE_SELF');
  }

  const user = await mongoose.connection.transaction(async (transaction) => {
    const updated = await User.findByIdAndUpdate(
      userId,
      { $set: { disabledAt: disabled ? new Date() : null }, $inc: { __v: 1 } },
      { returnDocument: 'after', runValidators: true, session: transaction },
    ).exec();
    if (!updated) throw new HttpError(404, 'USER_NOT_FOUND');

    if (disabled) await revokeAllSessions('staff', userId, transaction);
    return updated;
  });

  return adminStaffUser(user);
}

export const listStaffSessions = (userId: string) =>
  listSessionsForAccount('staff', userId, User as unknown as Model<never>);

export const revokeStaffSessions = (userId: string) =>
  revokeSessionsForAccount('staff', userId, User as unknown as Model<never>);

export interface ListCustomersInput {
  status: 'active' | 'disabled' | 'all';
  search?: string;
  page: number;
  limit: number;
}

export async function listCustomers(input: ListCustomersInput) {
  const filter = buildListFilter(input);
  const skip = (input.page - 1) * input.limit;
  const [customers, total] = await Promise.all([
    Customer.find(filter).sort({ createdAt: -1 }).skip(skip).limit(input.limit).exec(),
    Customer.countDocuments(filter).exec(),
  ]);

  return {
    customers: customers.map(adminCustomer),
    pagination: {
      page: input.page,
      limit: input.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / input.limit)),
    },
  };
}

export async function getCustomerById(customerId: string) {
  assertObjectId(customerId);
  const customer = await Customer.findById(customerId).exec();
  if (!customer) throw new HttpError(404, 'USER_NOT_FOUND');
  return adminCustomer(customer);
}

export interface UpdateCustomerInput {
  name?: string;
  email?: string;
  phone?: string | null;
  noShowCount?: number;
  password?: string;
}

export async function updateCustomer(customerId: string, input: UpdateCustomerInput) {
  assertObjectId(customerId);

  if (input.email !== undefined) {
    const existingStaff = await User.exists({ email: input.email }).exec();
    if (existingStaff) throw new HttpError(409, 'EMAIL_IN_USE');
  }

  const updates: Record<string, unknown> = {};
  if (input.name !== undefined) updates.name = input.name;
  if (input.email !== undefined) updates.email = input.email;
  if (input.phone !== undefined) updates.phone = input.phone;
  if (input.noShowCount !== undefined) updates.noShowCount = input.noShowCount;
  if (input.password !== undefined) updates.passwordHash = await hashPassword(input.password);

  try {
    const customer = await mongoose.connection.transaction(async (transaction) => {
      const updated = await Customer.findByIdAndUpdate(
        customerId,
        { $set: updates, $inc: { __v: 1 } },
        { returnDocument: 'after', runValidators: true, session: transaction },
      ).exec();
      if (!updated) throw new HttpError(404, 'USER_NOT_FOUND');

      if (input.password !== undefined) {
        await revokeAllSessions('customer', customerId, transaction);
      }
      return updated;
    });
    return adminCustomer(customer);
  } catch (error) {
    if (isDuplicateKey(error)) throw new HttpError(409, 'EMAIL_IN_USE');
    throw error;
  }
}

export async function setCustomerDisabled(customerId: string, disabled: boolean) {
  assertObjectId(customerId);

  const customer = await mongoose.connection.transaction(async (transaction) => {
    const updated = await Customer.findByIdAndUpdate(
      customerId,
      { $set: { disabledAt: disabled ? new Date() : null }, $inc: { __v: 1 } },
      { returnDocument: 'after', runValidators: true, session: transaction },
    ).exec();
    if (!updated) throw new HttpError(404, 'USER_NOT_FOUND');

    if (disabled) await revokeAllSessions('customer', customerId, transaction);
    return updated;
  });

  return adminCustomer(customer);
}

export const listCustomerSessions = (customerId: string) =>
  listSessionsForAccount('customer', customerId, Customer as unknown as Model<never>);

export const revokeCustomerSessions = (customerId: string) =>
  revokeSessionsForAccount('customer', customerId, Customer as unknown as Model<never>);
