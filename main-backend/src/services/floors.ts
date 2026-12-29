import mongoose, { type HydratedDocument } from 'mongoose';
import { Customer } from '../model/accounts.js';
import { Cart, type CartData } from '../model/cart.js';
import { Checkout, type CheckoutData, type SplitMode } from '../model/checkout.js';
import { DiningTable, TableVisit, type DiningTableData, type TableType, type TableVisitData } from '../model/dining.js';
import { notifySessionChanged } from '../sockets/index.js';
import { getRestaurantSettings } from './settings.js';
import { startCleaning } from './table-qr.js';
import { HttpError, isDuplicateKey } from '../utils/http-error.js';

const HALL_DISPLAY: Record<TableType, string> = {
  'walk-in': 'Hall A – Walk-In',
  reservable: 'Hall B – Reservable',
};

function assertObjectId(id: string) {
  if (!mongoose.isObjectIdOrHexString(id)) throw new HttpError(400, 'INVALID_ID');
}

function normalizeTableLabel(label: string): string {
  return label.trim().toUpperCase();
}

function buildQrSlug(label: string): string {
  const cleaned = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `restora-${cleaned || 'table'}`.slice(0, 64);
}

function generateJoinPin(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function formatClockTime(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(date);
  } catch {
    return date.toISOString().slice(11, 16);
  }
}

function computeItemsTotal(items: Array<{ unitPriceLkr: number; quantity: number }>): number {
  return items.reduce((sum, item) => sum + item.unitPriceLkr * item.quantity, 0);
}

type TableDoc = HydratedDocument<DiningTableData>;
type VisitDoc = HydratedDocument<TableVisitData>;
type CartDoc = HydratedDocument<CartData>;
type CheckoutDoc = HydratedDocument<CheckoutData>;

export type LiveTableStatus = 'free' | 'seated' | 'in-checkout' | 'cleaning' | 'reserved-soon' | 'inactive';

export interface AdminFloorTableView {
  id: string;
  label: string;
  hallType: TableType;
  hall: string;
  capacity: number;
  qrCodeSlug: string;
  isActive: boolean;
  status: LiveTableStatus;
  session: {
    visitId: string;
    joinPin: string;
    visitType: 'walk-in' | 'reservation';
    hostName: string;
    groupMembers: Array<{ id: string; name: string; isHost: boolean }>;
    currentRound: number;
    items: Array<{ id: string; name: string; quantity: number; unitPriceLkr: number }>;
    splitMode: SplitMode;
    paidLkr: number;
  } | null;
  upcomingReservation: {
    visitId: string;
    hostName: string;
    partySize: number;
    time: string;
    joinPin: string;
  } | null;
  /** When cleaning ends, or null if the table isn't being cleaned. */
  cleaningUntil: Date | null;
  /** The paired table-display tablet, or null if none is paired. */
  displayDevice: { pairedAt: Date; lastSeenAt: Date } | null;
}

async function hydrateAdminTables(tables: TableDoc[]): Promise<AdminFloorTableView[]> {
  if (tables.length === 0) return [];

  const settings = await getRestaurantSettings();
  const tableIds = tables.map((table) => table._id);
  const now = new Date();
  const reserveWindowEnd = new Date(now.getTime() + 4 * 60 * 60 * 1000);

  const [activeVisits, upcomingVisits] = await Promise.all([
    TableVisit.find({ tableId: { $in: tableIds }, status: 'seated' }).exec(),
    TableVisit.find({
      tableId: { $in: tableIds },
      status: 'reserved',
      startsAt: { $lte: reserveWindowEnd },
      endsAt: { $gt: now },
    })
      .sort({ startsAt: 1 })
      .exec(),
  ]);

  const visitIds = activeVisits.map((visit) => visit._id);
  const carts =
    visitIds.length > 0 ? await Cart.find({ visitId: { $in: visitIds }, status: { $ne: 'closed' } }).exec() : [];

  const checkoutIds = carts
    .map((cart) => cart.activeCheckoutId)
    .filter((id): id is NonNullable<typeof id> => Boolean(id));

  const checkouts = checkoutIds.length > 0 ? await Checkout.find({ _id: { $in: checkoutIds } }).exec() : [];

  const activeVisitByTable = new Map<string, VisitDoc>();
  for (const visit of activeVisits) {
    activeVisitByTable.set(visit.tableId.toString(), visit);
  }

  const upcomingVisitByTable = new Map<string, VisitDoc>();
  for (const visit of upcomingVisits) {
    const key = visit.tableId.toString();
    if (!upcomingVisitByTable.has(key)) {
      upcomingVisitByTable.set(key, visit);
    }
  }

  const cartByVisit = new Map<string, CartDoc>();
  for (const cart of carts) {
    cartByVisit.set(cart.visitId.toString(), cart);
  }

  const checkoutById = new Map<string, CheckoutDoc>();
  for (const checkout of checkouts) {
    checkoutById.set(checkout._id.toString(), checkout);
  }

  return tables.map((table) => {
    const tableId = table._id.toString();
    const activeVisit = activeVisitByTable.get(tableId) ?? null;
    const upcomingVisit = activeVisit ? null : (upcomingVisitByTable.get(tableId) ?? null);
    const cart = activeVisit ? (cartByVisit.get(activeVisit._id.toString()) ?? null) : null;
    const checkout = cart?.activeCheckoutId ? (checkoutById.get(cart.activeCheckoutId.toString()) ?? null) : null;

    const cleaningUntil = table.cleaningUntil && table.cleaningUntil > now ? table.cleaningUntil : null;

    let status: LiveTableStatus = 'free';
    if (!table.isActive) {
      status = 'inactive';
    } else if (activeVisit) {
      status = cart?.status === 'in-checkout' || checkout ? 'in-checkout' : 'seated';
    } else if (cleaningUntil) {
      status = 'cleaning';
    } else if (upcomingVisit) {
      status = 'reserved-soon';
    }

    const session = activeVisit
      ? {
          visitId: activeVisit._id.toString(),
          joinPin: activeVisit.joinPin,
          visitType: activeVisit.visitType,
          hostName: activeVisit.hostName ?? 'Guest',
          groupMembers: (cart?.participants ?? []).map((member, index) => ({
            id: member.customerId?.toString() ?? `guest-${activeVisit._id.toString()}-${index}`,
            name: member.displayName,
            isHost:
              Boolean(member.isHost) ||
              (activeVisit.hostCustomerId && member.customerId
                ? activeVisit.hostCustomerId.equals(member.customerId)
                : index === 0),
          })),
          currentRound: cart?.currentRound ?? 1,
          items: (cart?.items ?? []).map((item) => ({
            id: item._id.toString(),
            name: item.name,
            quantity: item.quantity,
            unitPriceLkr: item.unitPriceLkr,
          })),
          splitMode: (checkout?.splitMode ?? 'free-queue') as SplitMode,
          paidLkr: checkout?.paidAmountLkr ?? 0,
        }
      : null;

    const upcomingReservation = upcomingVisit
      ? {
          visitId: upcomingVisit._id.toString(),
          hostName: upcomingVisit.hostName ?? 'Guest',
          partySize: upcomingVisit.partySize,
          time: formatClockTime(upcomingVisit.startsAt, settings.timezone),
          joinPin: upcomingVisit.joinPin,
        }
      : null;

    return {
      id: tableId,
      label: table.label,
      hallType: table.tableType,
      hall: table.hall,
      capacity: table.capacity,
      qrCodeSlug: table.qrCodeSlug,
      isActive: table.isActive,
      status,
      session,
      upcomingReservation,
      cleaningUntil,
      displayDevice: table.displayDevice
        ? { pairedAt: table.displayDevice.pairedAt, lastSeenAt: table.displayDevice.lastSeenAt }
        : null,
    };
  });
}

export async function listAdminFloorTables() {
  const tables = await DiningTable.find().sort({ tableType: 1, label: 1 }).exec();
  return hydrateAdminTables(tables);
}

export async function getAdminFloorTableById(tableId: string): Promise<AdminFloorTableView> {
  assertObjectId(tableId);
  const table = await DiningTable.findById(tableId).exec();
  if (!table) throw new HttpError(404, 'TABLE_NOT_FOUND');
  const [hydrated] = await hydrateAdminTables([table]);
  return hydrated;
}

export async function createAdminTable(input: {
  label: string;
  hallType: TableType;
  capacity: number;
  isActive: boolean;
}) {
  const label = normalizeTableLabel(input.label);
  const qrCodeSlug = buildQrSlug(label);

  try {
    const created = await DiningTable.create({
      label,
      hall: HALL_DISPLAY[input.hallType],
      tableType: input.hallType,
      capacity: input.capacity,
      qrCodeSlug,
      activeVisitId: null,
      isActive: input.isActive,
    });
    return getAdminFloorTableById(created._id.toString());
  } catch (error) {
    if (isDuplicateKey(error)) throw new HttpError(409, 'TABLE_ALREADY_EXISTS');
    throw error;
  }
}

export async function updateAdminTable(
  tableId: string,
  input: {
    label?: string;
    hallType?: TableType;
    capacity?: number;
    isActive?: boolean;
  },
) {
  assertObjectId(tableId);
  const existing = await DiningTable.findById(tableId).exec();
  if (!existing) throw new HttpError(404, 'TABLE_NOT_FOUND');

  const activeVisit = await TableVisit.exists({ tableId: existing._id, status: 'seated' }).exec();
  if (activeVisit) {
    if (input.hallType !== undefined && input.hallType !== existing.tableType) {
      throw new HttpError(409, 'ACTIVE_SESSION_EXISTS');
    }
    if (input.isActive === false) {
      throw new HttpError(409, 'ACTIVE_SESSION_EXISTS');
    }
  }

  if (input.label !== undefined) {
    const normalized = normalizeTableLabel(input.label);
    existing.label = normalized;
    existing.qrCodeSlug = buildQrSlug(normalized);
  }
  if (input.hallType !== undefined) {
    existing.tableType = input.hallType;
    existing.hall = HALL_DISPLAY[input.hallType];
  }
  if (input.capacity !== undefined) {
    existing.capacity = input.capacity;
  }
  if (input.isActive !== undefined) {
    existing.isActive = input.isActive;
  }

  try {
    await existing.save();
    return getAdminFloorTableById(existing._id.toString());
  } catch (error) {
    if (isDuplicateKey(error)) throw new HttpError(409, 'TABLE_ALREADY_EXISTS');
    throw error;
  }
}

export async function deleteAdminTable(tableId: string) {
  assertObjectId(tableId);
  const existing = await DiningTable.findById(tableId).exec();
  if (!existing) throw new HttpError(404, 'TABLE_NOT_FOUND');

  const activeVisit = await TableVisit.exists({ tableId: existing._id, status: 'seated' }).exec();
  if (activeVisit) throw new HttpError(409, 'ACTIVE_SESSION_EXISTS');

  await mongoose.connection.transaction(async (transaction) => {
    await TableVisit.updateMany(
      { tableId: existing._id, status: { $in: ['held', 'reserved'] } },
      { $set: { status: 'cancelled', cancelledReason: 'Table deleted by admin' } },
      { session: transaction },
    ).exec();
    await DiningTable.deleteOne({ _id: existing._id }, { session: transaction }).exec();
  });

  return { deletedId: tableId, label: existing.label };
}

export async function startAdminWalkInSession(tableId: string, input: { hostName: string; partySize: number }) {
  assertObjectId(tableId);
  const table = await DiningTable.findById(tableId).exec();
  if (!table) throw new HttpError(404, 'TABLE_NOT_FOUND');
  if (!table.isActive) throw new HttpError(409, 'TABLE_NOT_ACTIVE');

  const alreadySeated = await TableVisit.exists({ tableId: table._id, status: 'seated' }).exec();
  if (alreadySeated) throw new HttpError(409, 'ACTIVE_SESSION_EXISTS');

  const partySize = Math.min(input.partySize, table.capacity);
  const settings = await getRestaurantSettings();
  const now = new Date();
  const endsAt = new Date(now.getTime() + settings.defaultVisitMinutes * 60 * 1000);
  const joinPin = generateJoinPin();

  await mongoose.connection.transaction(async (transaction) => {
    const [visit] = await TableVisit.create(
      [
        {
          tableId: table._id,
          hostCustomerId: null,
          hostName: input.hostName.trim(),
          visitType: 'walk-in',
          partySize,
          joinPin,
          status: 'seated',
          startsAt: now,
          endsAt,
          checkedInAt: now,
        },
      ],
      { session: transaction },
    );

    const participants = Array.from({ length: partySize }, (_, index) => ({
      customerId: null,
      displayName: index === 0 ? input.hostName.trim() : `Guest ${index + 1}`,
      isHost: index === 0,
      joinedAt: now,
    }));

    await Cart.create(
      [
        {
          visitId: visit._id,
          tableId: table._id,
          hostCustomerId: null,
          currentRound: 1,
          status: 'open',
          participants,
          items: [],
          activeCheckoutId: null,
        },
      ],
      { session: transaction },
    );

    await DiningTable.updateOne(
      { _id: table._id },
      { $set: { activeVisitId: visit._id, cleaningUntil: null } },
      { session: transaction },
    ).exec();
  });

  return getAdminFloorTableById(tableId);
}

export async function seatAdminReservation(tableId: string) {
  assertObjectId(tableId);
  const table = await DiningTable.findById(tableId).exec();
  if (!table) throw new HttpError(404, 'TABLE_NOT_FOUND');
  if (!table.isActive) throw new HttpError(409, 'TABLE_NOT_ACTIVE');

  const alreadySeated = await TableVisit.exists({ tableId: table._id, status: 'seated' }).exec();
  if (alreadySeated) throw new HttpError(409, 'ACTIVE_SESSION_EXISTS');

  const now = new Date();
  const reserveWindowEnd = new Date(now.getTime() + 4 * 60 * 60 * 1000);
  const reservation = await TableVisit.findOne({
    tableId: table._id,
    status: 'reserved',
    startsAt: { $lte: reserveWindowEnd },
    endsAt: { $gt: now },
  })
    .sort({ startsAt: 1 })
    .exec();

  if (!reservation) throw new HttpError(404, 'RESERVATION_NOT_FOUND');

  await mongoose.connection.transaction(async (transaction) => {
    reservation.status = 'seated';
    reservation.checkedInAt = now;
    await reservation.save({ session: transaction });

    await Cart.create(
      [
        {
          visitId: reservation._id,
          tableId: table._id,
          hostCustomerId: reservation.hostCustomerId ?? null,
          currentRound: 1,
          status: 'open',
          participants: [
            {
              customerId: reservation.hostCustomerId ?? null,
              displayName: reservation.hostName ?? 'Guest',
              isHost: true,
              joinedAt: now,
            },
          ],
          items: [],
          activeCheckoutId: null,
        },
      ],
      { session: transaction },
    );

    await DiningTable.updateOne(
      { _id: table._id },
      { $set: { activeVisitId: reservation._id, cleaningUntil: null } },
      { session: transaction },
    ).exec();
  });

  return getAdminFloorTableById(tableId);
}

export async function releaseAdminReservation(tableId: string) {
  assertObjectId(tableId);
  const table = await DiningTable.findById(tableId).exec();
  if (!table) throw new HttpError(404, 'TABLE_NOT_FOUND');

  const now = new Date();
  const reserveWindowEnd = new Date(now.getTime() + 4 * 60 * 60 * 1000);
  const reservation = await TableVisit.findOne({
    tableId: table._id,
    status: 'reserved',
    startsAt: { $lte: reserveWindowEnd },
    endsAt: { $gt: now },
  })
    .sort({ startsAt: 1 })
    .exec();

  if (!reservation) throw new HttpError(404, 'RESERVATION_NOT_FOUND');

  reservation.status = 'cancelled';
  reservation.cancelledReason = 'Released by admin';
  await reservation.save();

  return getAdminFloorTableById(tableId);
}

export async function updateAdminTableSplitMode(tableId: string, splitMode: SplitMode) {
  assertObjectId(tableId);
  const visit = await TableVisit.findOne({ tableId, status: 'seated' }).exec();
  if (!visit) throw new HttpError(404, 'ACTIVE_SESSION_NOT_FOUND');

  const cart = await Cart.findOne({ visitId: visit._id, status: { $ne: 'closed' } }).exec();
  if (!cart) throw new HttpError(404, 'CART_NOT_FOUND');

  if (cart.activeCheckoutId) {
    await Checkout.updateOne({ _id: cart.activeCheckoutId }, { $set: { splitMode } }).exec();
  } else {
    const totalAmountLkr = computeItemsTotal(cart.items);
    const checkout = await Checkout.create({
      cartId: cart._id,
      visitId: visit._id,
      tableId: visit.tableId,
      round: cart.currentRound,
      status: 'splitting',
      splitMode,
      totalAmountLkr,
      paidAmountLkr: 0,
      remainingAmountLkr: totalAmountLkr,
      items: cart.items.map((item) => ({
        menuItemId: item.menuItemId ?? null,
        name: item.name,
        unitPriceLkr: item.unitPriceLkr,
        quantity: item.quantity,
        addedByCustomerId: item.addedByCustomerId ?? null,
      })),
    });
    cart.activeCheckoutId = checkout._id;
    await cart.save();
  }

  return getAdminFloorTableById(tableId);
}

export async function forceCloseAdminSession(tableId: string) {
  assertObjectId(tableId);
  const table = await DiningTable.findById(tableId).exec();
  if (!table) throw new HttpError(404, 'TABLE_NOT_FOUND');

  const activeVisits = await TableVisit.find({ tableId: table._id, status: 'seated' }).exec();
  if (activeVisits.length === 0) throw new HttpError(404, 'ACTIVE_SESSION_NOT_FOUND');

  const now = new Date();
  const visitIds = activeVisits.map((visit) => visit._id);
  const carts = await Cart.find({ visitId: { $in: visitIds }, status: { $ne: 'closed' } }).exec();

  await mongoose.connection.transaction(async (transaction) => {
    await TableVisit.updateMany(
      { _id: { $in: visitIds } },
      { $set: { status: 'closed', closedAt: now, cancelledReason: 'Force closed by admin' } },
      { session: transaction },
    ).exec();

    await Cart.updateMany(
      { visitId: { $in: visitIds }, status: { $ne: 'closed' } },
      { $set: { status: 'closed', activeCheckoutId: null } },
      { session: transaction },
    ).exec();

    await Checkout.updateMany(
      { visitId: { $in: visitIds }, status: { $in: ['splitting', 'paying'] } },
      { $set: { status: 'cancelled' } },
      { session: transaction },
    ).exec();

    await DiningTable.updateOne({ _id: table._id }, { $set: startCleaning(now) }, { session: transaction }).exec();
  });

  notifySessionChanged(carts.flatMap((cart) => cart.participants));
  return getAdminFloorTableById(tableId);
}

/** Ends cleaning early. The tablet then shows a new QR code. */
export async function markAdminTableReady(tableId: string) {
  assertObjectId(tableId);
  const now = new Date();
  await DiningTable.updateOne({ _id: tableId, cleaningUntil: { $gt: now } }, { $set: { cleaningUntil: now } }).exec();
  return getAdminFloorTableById(tableId);
}

export async function seedDefaultFloorTables(): Promise<{ seeded: boolean; count: number }> {
  const existingCount = await DiningTable.countDocuments().exec();
  if (existingCount > 0) {
    return { seeded: false, count: existingCount };
  }

  const now = new Date();
  const visitEndsAt = new Date(now.getTime() + 90 * 60 * 1000);
  const resW5Start = new Date(now.getTime() + 45 * 60 * 1000);
  const resW5End = new Date(resW5Start.getTime() + 90 * 60 * 1000);
  const resR2Start = new Date(now.getTime() + 75 * 60 * 1000);
  const resR2End = new Date(resR2Start.getTime() + 90 * 60 * 1000);

  await mongoose.connection.transaction(async (transaction) => {
    const createdTables = await DiningTable.insertMany(
      [
        {
          label: 'W-01',
          hall: HALL_DISPLAY['walk-in'],
          tableType: 'walk-in',
          capacity: 4,
          qrCodeSlug: 'restora-w-01',
          isActive: true,
        },
        {
          label: 'W-02',
          hall: HALL_DISPLAY['walk-in'],
          tableType: 'walk-in',
          capacity: 4,
          qrCodeSlug: 'restora-w-02',
          isActive: true,
        },
        {
          label: 'W-03',
          hall: HALL_DISPLAY['walk-in'],
          tableType: 'walk-in',
          capacity: 2,
          qrCodeSlug: 'restora-w-03',
          isActive: true,
        },
        {
          label: 'W-04',
          hall: HALL_DISPLAY['walk-in'],
          tableType: 'walk-in',
          capacity: 6,
          qrCodeSlug: 'restora-w-04',
          isActive: true,
        },
        {
          label: 'W-05',
          hall: HALL_DISPLAY['walk-in'],
          tableType: 'walk-in',
          capacity: 4,
          qrCodeSlug: 'restora-w-05',
          isActive: true,
        },
        {
          label: 'W-06',
          hall: HALL_DISPLAY['walk-in'],
          tableType: 'walk-in',
          capacity: 4,
          qrCodeSlug: 'restora-w-06',
          isActive: true,
        },
        {
          label: 'R-01',
          hall: HALL_DISPLAY.reservable,
          tableType: 'reservable',
          capacity: 4,
          qrCodeSlug: 'restora-r-01',
          isActive: true,
        },
        {
          label: 'R-02',
          hall: HALL_DISPLAY.reservable,
          tableType: 'reservable',
          capacity: 8,
          qrCodeSlug: 'restora-r-02',
          isActive: true,
        },
        {
          label: 'R-03',
          hall: HALL_DISPLAY.reservable,
          tableType: 'reservable',
          capacity: 2,
          qrCodeSlug: 'restora-r-03',
          isActive: true,
        },
        {
          label: 'R-04',
          hall: HALL_DISPLAY.reservable,
          tableType: 'reservable',
          capacity: 6,
          qrCodeSlug: 'restora-r-04',
          isActive: false,
        },
      ],
      { session: transaction },
    );

    const byLabel = new Map(createdTables.map((table) => [table.label, table]));

    const createActiveSample = async (config: {
      label: string;
      visitType: 'walk-in' | 'reservation';
      hostName: string;
      joinPin: string;
      members: string[];
      currentRound: number;
      items: Array<{ name: string; quantity: number; unitPriceLkr: number }>;
      inCheckout?: boolean;
      splitMode: SplitMode;
      paidLkr: number;
    }) => {
      const table = byLabel.get(config.label);
      if (!table) return;

      const [visit] = await TableVisit.create(
        [
          {
            tableId: table._id,
            hostCustomerId: null,
            hostName: config.hostName,
            visitType: config.visitType,
            partySize: config.members.length,
            joinPin: config.joinPin,
            status: 'seated',
            startsAt: now,
            endsAt: visitEndsAt,
            checkedInAt: now,
          },
        ],
        { session: transaction },
      );

      const [cart] = await Cart.create(
        [
          {
            visitId: visit._id,
            tableId: table._id,
            hostCustomerId: null,
            currentRound: config.currentRound,
            status: config.inCheckout ? 'in-checkout' : 'open',
            participants: config.members.map((name, index) => ({
              customerId: null,
              displayName: name,
              isHost: index === 0,
              joinedAt: now,
            })),
            items: config.items.map((item) => ({
              menuItemId: null,
              name: item.name,
              unitPriceLkr: item.unitPriceLkr,
              quantity: item.quantity,
              addedByCustomerId: null,
            })),
            activeCheckoutId: null,
          },
        ],
        { session: transaction },
      );

      const totalAmountLkr = computeItemsTotal(config.items);
      const [checkout] = await Checkout.create(
        [
          {
            cartId: cart._id,
            visitId: visit._id,
            tableId: table._id,
            round: config.currentRound,
            status: config.inCheckout ? 'paying' : 'splitting',
            splitMode: config.splitMode,
            totalAmountLkr,
            paidAmountLkr: config.paidLkr,
            remainingAmountLkr: Math.max(0, totalAmountLkr - config.paidLkr),
            items: cart.items.map((item) => ({
              menuItemId: null,
              name: item.name,
              unitPriceLkr: item.unitPriceLkr,
              quantity: item.quantity,
              addedByCustomerId: null,
            })),
          },
        ],
        { session: transaction },
      );

      await Cart.updateOne(
        { _id: cart._id },
        { $set: { activeCheckoutId: checkout._id } },
        { session: transaction },
      ).exec();

      await DiningTable.updateOne(
        { _id: table._id },
        { $set: { activeVisitId: visit._id } },
        { session: transaction },
      ).exec();
    };

    await createActiveSample({
      label: 'W-02',
      visitType: 'walk-in',
      hostName: 'Sandev',
      joinPin: '3194',
      members: ['Sandev', 'Dineth', 'Ishara'],
      currentRound: 2,
      items: [
        { name: 'Margherita Pizza', quantity: 1, unitPriceLkr: 1800 },
        { name: 'Iced Tea', quantity: 2, unitPriceLkr: 825 },
      ],
      splitMode: 'free-queue',
      paidLkr: 0,
    });

    await createActiveSample({
      label: 'W-03',
      visitType: 'walk-in',
      hostName: 'Amaya',
      joinPin: '7402',
      members: ['Amaya', 'Kasun'],
      currentRound: 1,
      items: [
        { name: 'Caesar Salad', quantity: 1, unitPriceLkr: 750 },
        { name: 'Fresh Lime Soda', quantity: 2, unitPriceLkr: 225 },
      ],
      inCheckout: true,
      splitMode: 'percentage',
      paidLkr: 600,
    });

    await createActiveSample({
      label: 'W-06',
      visitType: 'walk-in',
      hostName: 'Ayesha',
      joinPin: '5580',
      members: ['Ayesha', 'Senuri', 'Rohan'],
      currentRound: 1,
      items: [
        { name: 'Truffle Mushroom Pasta', quantity: 1, unitPriceLkr: 1450 },
        { name: 'Sparkling Water', quantity: 2, unitPriceLkr: 325 },
      ],
      splitMode: 'fixed-amount',
      paidLkr: 0,
    });

    await createActiveSample({
      label: 'R-01',
      visitType: 'reservation',
      hostName: 'Sandev',
      joinPin: '4829',
      members: ['Sandev', 'Kavindu', 'Nimeshi', 'Tharushi'],
      currentRound: 2,
      items: [
        { name: 'Margherita Pizza', quantity: 1, unitPriceLkr: 1800 },
        { name: 'Iced Tea', quantity: 2, unitPriceLkr: 825 },
      ],
      splitMode: 'free-queue',
      paidLkr: 0,
    });

    const w05 = byLabel.get('W-05');
    if (w05) {
      await TableVisit.create(
        [
          {
            tableId: w05._id,
            hostCustomerId: null,
            hostName: 'Nethmi',
            visitType: 'reservation',
            partySize: 4,
            joinPin: '6128',
            status: 'reserved',
            startsAt: resW5Start,
            endsAt: resW5End,
          },
        ],
        { session: transaction },
      );
    }

    const r02 = byLabel.get('R-02');
    if (r02) {
      await TableVisit.create(
        [
          {
            tableId: r02._id,
            hostCustomerId: null,
            hostName: 'Malith',
            visitType: 'reservation',
            partySize: 6,
            joinPin: '9041',
            status: 'reserved',
            startsAt: resR2Start,
            endsAt: resR2End,
          },
        ],
        { session: transaction },
      );
    }
  });

  return { seeded: true, count: 10 };
}

/* ---------- Customer QR Table Destination Services ---------- */

async function resolveTableBySlug(slug: string) {
  const normalized = slug.trim().toLowerCase();
  const table = await DiningTable.findOne({ qrCodeSlug: normalized }).exec();
  if (!table) throw new HttpError(404, 'TABLE_NOT_FOUND');
  return table;
}

export async function getPublicTableOverview(slug: string) {
  const table = await resolveTableBySlug(slug);
  const [hydrated] = await hydrateAdminTables([table]);

  return {
    table: {
      id: hydrated.id,
      label: hydrated.label,
      hallType: hydrated.hallType,
      hall: hydrated.hall,
      capacity: hydrated.capacity,
      qrCodeSlug: hydrated.qrCodeSlug,
      isActive: hydrated.isActive,
      status: hydrated.status,
      hasActiveSession: Boolean(hydrated.session),
      partyCount: hydrated.session?.groupMembers.length ?? 0,
      currentRound: hydrated.session?.currentRound ?? null,
      upcomingTime: hydrated.upcomingReservation?.time ?? null,
    },
  };
}

export async function getCustomerTableSession(slug: string, customerId: string) {
  const table = await resolveTableBySlug(slug);
  const [hydrated] = await hydrateAdminTables([table]);
  const activeVisit = await TableVisit.findOne({ tableId: table._id, status: 'seated' }).exec();
  const cart = activeVisit ? await Cart.findOne({ visitId: activeVisit._id, status: { $ne: 'closed' } }).exec() : null;

  const isHost = Boolean(activeVisit?.hostCustomerId && activeVisit.hostCustomerId.toString() === customerId);
  const isParticipant = Boolean(
    isHost || cart?.participants.some((participant) => participant.customerId?.toString() === customerId),
  );

  return {
    table: {
      id: hydrated.id,
      label: hydrated.label,
      hallType: hydrated.hallType,
      hall: hydrated.hall,
      capacity: hydrated.capacity,
      qrCodeSlug: hydrated.qrCodeSlug,
      isActive: hydrated.isActive,
      status: hydrated.status,
    },
    joined: isParticipant,
    isHost,
    session:
      isParticipant && hydrated.session
        ? {
            ...hydrated.session,
            totalLkr: computeItemsTotal(hydrated.session.items),
            remainingLkr: Math.max(0, computeItemsTotal(hydrated.session.items) - hydrated.session.paidLkr),
          }
        : null,
  };
}

export async function startCustomerTableSession(slug: string, customerId: string, partySize: number) {
  assertObjectId(customerId);
  const [table, customer] = await Promise.all([resolveTableBySlug(slug), Customer.findById(customerId).exec()]);

  if (!customer || customer.disabledAt) throw new HttpError(403, 'ACCOUNT_DISABLED');
  if (!table.isActive) throw new HttpError(409, 'TABLE_NOT_ACTIVE');
  if (partySize > table.capacity) throw new HttpError(400, 'PARTY_EXCEEDS_CAPACITY');

  const existingSeated = await TableVisit.exists({ tableId: table._id, status: 'seated' }).exec();
  if (existingSeated) throw new HttpError(409, 'ACTIVE_SESSION_EXISTS');

  const settings = await getRestaurantSettings();
  const now = new Date();
  const endsAt = new Date(now.getTime() + settings.defaultVisitMinutes * 60 * 1000);
  const joinPin = generateJoinPin();

  await mongoose.connection.transaction(async (transaction) => {
    const [visit] = await TableVisit.create(
      [
        {
          tableId: table._id,
          hostCustomerId: customer._id,
          hostName: customer.name,
          visitType: 'walk-in',
          partySize,
          joinPin,
          status: 'seated',
          startsAt: now,
          endsAt,
          checkedInAt: now,
        },
      ],
      { session: transaction },
    );

    await Cart.create(
      [
        {
          visitId: visit._id,
          tableId: table._id,
          hostCustomerId: customer._id,
          currentRound: 1,
          status: 'open',
          participants: [
            {
              customerId: customer._id,
              displayName: customer.name,
              isHost: true,
              joinedAt: now,
            },
          ],
          items: [],
          activeCheckoutId: null,
        },
      ],
      { session: transaction },
    );

    await DiningTable.updateOne(
      { _id: table._id },
      { $set: { activeVisitId: visit._id } },
      { session: transaction },
    ).exec();
  });

  return getCustomerTableSession(slug, customerId);
}

export async function joinCustomerTableSession(slug: string, customerId: string, joinPin: string) {
  assertObjectId(customerId);
  const [table, customer] = await Promise.all([resolveTableBySlug(slug), Customer.findById(customerId).exec()]);

  if (!customer || customer.disabledAt) throw new HttpError(403, 'ACCOUNT_DISABLED');
  if (!table.isActive) throw new HttpError(409, 'TABLE_NOT_ACTIVE');

  const visit = await TableVisit.findOne({ tableId: table._id, status: 'seated' }).exec();
  if (!visit) throw new HttpError(404, 'ACTIVE_SESSION_NOT_FOUND');
  if (visit.joinPin !== joinPin.trim()) throw new HttpError(403, 'INVALID_JOIN_PIN');

  const cart = await Cart.findOne({ visitId: visit._id, status: { $ne: 'closed' } }).exec();
  if (!cart) throw new HttpError(404, 'CART_NOT_FOUND');

  const alreadyJoined = cart.participants.some((participant) => participant.customerId?.toString() === customerId);

  if (!alreadyJoined) {
    if (cart.participants.length >= table.capacity) {
      throw new HttpError(409, 'TABLE_AT_CAPACITY');
    }
    cart.participants.push({
      customerId: customer._id,
      displayName: customer.name,
      isHost: false,
      joinedAt: new Date(),
    });
    await cart.save();
  }

  return getCustomerTableSession(slug, customerId);
}

async function requireJoinedCart(slug: string, customerId: string) {
  assertObjectId(customerId);
  const table = await resolveTableBySlug(slug);
  const visit = await TableVisit.findOne({ tableId: table._id, status: 'seated' }).exec();
  if (!visit) throw new HttpError(404, 'ACTIVE_SESSION_NOT_FOUND');

  const cart = await Cart.findOne({ visitId: visit._id, status: { $ne: 'closed' } }).exec();
  if (!cart) throw new HttpError(404, 'CART_NOT_FOUND');

  const isHost = visit.hostCustomerId?.toString() === customerId;
  const isParticipant = isHost || cart.participants.some((p) => p.customerId?.toString() === customerId);
  if (!isParticipant) throw new HttpError(403, 'NOT_IN_TABLE_SESSION');

  return { table, visit, cart, isHost };
}

export async function addCustomerCartItem(
  slug: string,
  customerId: string,
  input: { name: string; unitPriceLkr: number; quantity: number },
) {
  const { cart } = await requireJoinedCart(slug, customerId);
  if (cart.status === 'in-checkout') throw new HttpError(409, 'CART_IN_CHECKOUT');

  cart.items.push({
    menuItemId: null,
    name: input.name.trim(),
    unitPriceLkr: input.unitPriceLkr,
    quantity: input.quantity,
    addedByCustomerId: new mongoose.Types.ObjectId(customerId),
  });
  await cart.save();

  if (cart.activeCheckoutId) {
    const totalAmountLkr = computeItemsTotal(cart.items);
    await Checkout.updateOne(
      { _id: cart.activeCheckoutId },
      {
        $set: {
          totalAmountLkr,
          remainingAmountLkr: totalAmountLkr,
          items: cart.items.map((item) => ({
            menuItemId: item.menuItemId ?? null,
            name: item.name,
            unitPriceLkr: item.unitPriceLkr,
            quantity: item.quantity,
            addedByCustomerId: item.addedByCustomerId ?? null,
          })),
        },
      },
    ).exec();
  }

  return getCustomerTableSession(slug, customerId);
}

export async function startCustomerCheckout(slug: string, customerId: string, splitMode: SplitMode) {
  const { table, visit, cart } = await requireJoinedCart(slug, customerId);
  if (cart.items.length === 0) throw new HttpError(400, 'EMPTY_CART');

  const totalAmountLkr = computeItemsTotal(cart.items);

  if (cart.activeCheckoutId) {
    await Checkout.updateOne(
      { _id: cart.activeCheckoutId },
      {
        $set: {
          status: 'paying',
          splitMode,
          totalAmountLkr,
          remainingAmountLkr: Math.max(0, totalAmountLkr),
          items: cart.items.map((item) => ({
            menuItemId: item.menuItemId ?? null,
            name: item.name,
            unitPriceLkr: item.unitPriceLkr,
            quantity: item.quantity,
            addedByCustomerId: item.addedByCustomerId ?? null,
          })),
        },
      },
    ).exec();
  } else {
    const checkout = await Checkout.create({
      cartId: cart._id,
      visitId: visit._id,
      tableId: table._id,
      round: cart.currentRound,
      status: 'paying',
      splitMode,
      totalAmountLkr,
      paidAmountLkr: 0,
      remainingAmountLkr: totalAmountLkr,
      items: cart.items.map((item) => ({
        menuItemId: item.menuItemId ?? null,
        name: item.name,
        unitPriceLkr: item.unitPriceLkr,
        quantity: item.quantity,
        addedByCustomerId: item.addedByCustomerId ?? null,
      })),
    });
    cart.activeCheckoutId = checkout._id;
  }

  cart.status = 'in-checkout';
  await cart.save();

  return getCustomerTableSession(slug, customerId);
}

export async function payCustomerCheckout(slug: string, customerId: string, amountLkr: number) {
  const { cart } = await requireJoinedCart(slug, customerId);
  if (!cart.activeCheckoutId || cart.status !== 'in-checkout') {
    throw new HttpError(409, 'NO_ACTIVE_CHECKOUT');
  }

  const checkout = await Checkout.findById(cart.activeCheckoutId).exec();
  if (!checkout || checkout.status === 'paid' || checkout.status === 'cancelled') {
    throw new HttpError(409, 'NO_ACTIVE_CHECKOUT');
  }

  const payAmount = Math.min(amountLkr, checkout.remainingAmountLkr);
  checkout.contributions.push({
    customerId: new mongoose.Types.ObjectId(customerId),
    amountLkr: payAmount,
    type: 'member-share',
    paidAt: new Date(),
  });
  checkout.paidAmountLkr += payAmount;
  checkout.remainingAmountLkr = Math.max(0, checkout.totalAmountLkr - checkout.paidAmountLkr);

  if (checkout.remainingAmountLkr === 0) {
    checkout.status = 'paid';
    await checkout.save();

    cart.currentRound += 1;
    cart.status = 'open';
    cart.items.splice(0, cart.items.length);
    cart.activeCheckoutId = null;
    await cart.save();
  } else {
    checkout.status = 'paying';
    await checkout.save();
  }

  return getCustomerTableSession(slug, customerId);
}

export async function endCustomerTableSession(slug: string, customerId: string) {
  const { table, visit, cart, isHost } = await requireJoinedCart(slug, customerId);
  if (!isHost) throw new HttpError(403, 'ONLY_HOST_CAN_END');

  const now = new Date();
  await mongoose.connection.transaction(async (transaction) => {
    visit.status = 'closed';
    visit.closedAt = now;
    await visit.save({ session: transaction });

    cart.status = 'closed';
    cart.activeCheckoutId = null;
    await cart.save({ session: transaction });

    await Checkout.updateMany(
      { visitId: visit._id, status: { $in: ['splitting', 'paying'] } },
      { $set: { status: 'cancelled' } },
      { session: transaction },
    ).exec();

    await DiningTable.updateOne({ _id: table._id }, { $set: { activeVisitId: null } }, { session: transaction }).exec();
  });

  return getCustomerTableSession(slug, customerId);
}
