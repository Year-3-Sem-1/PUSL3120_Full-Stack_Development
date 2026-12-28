import { RestaurantSettings } from '../model/accounts.js';
import type { UpdateSettingsInput } from '../validators/settings.js';

const SETTINGS_ID = 'restaurant';

function formatSettings(doc: {
  _id: string;
  name: string;
  timezone: string;
  currency: 'LKR';
  bookingHours: Array<{ weekday: number; startMinute: number; endMinute: number }>;
  defaultVisitMinutes: number;
  minReservationMinutes: number;
  maxReservationMinutes: number;
  noShowWarningMinutes: number;
  noShowCancelMinutes: number;
  freeSplitTurnSeconds: number;
  createdAt?: Date;
  updatedAt?: Date;
}) {
  return {
    id: doc._id,
    name: doc.name,
    timezone: doc.timezone,
    currency: doc.currency,
    bookingHours: doc.bookingHours.map((slot) => ({
      weekday: slot.weekday,
      startMinute: slot.startMinute,
      endMinute: slot.endMinute,
    })),
    defaultVisitMinutes: doc.defaultVisitMinutes,
    minReservationMinutes: doc.minReservationMinutes,
    maxReservationMinutes: doc.maxReservationMinutes,
    noShowWarningMinutes: doc.noShowWarningMinutes,
    noShowCancelMinutes: doc.noShowCancelMinutes,
    freeSplitTurnSeconds: doc.freeSplitTurnSeconds,
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? null,
  };
}

export async function getRestaurantSettings() {
  const existing = await RestaurantSettings.findById(SETTINGS_ID).exec();
  if (existing) return formatSettings(existing);

  const created = await RestaurantSettings.create({
    _id: SETTINGS_ID,
    name: 'Restora',
    timezone: 'Asia/Colombo',
    currency: 'LKR',
    bookingHours: [],
    defaultVisitMinutes: 120,
    minReservationMinutes: 30,
    maxReservationMinutes: 180,
    noShowWarningMinutes: 10,
    noShowCancelMinutes: 20,
    freeSplitTurnSeconds: 30,
  });

  return formatSettings(created);
}

export async function updateRestaurantSettings(input: UpdateSettingsInput) {
  let doc = await RestaurantSettings.findById(SETTINGS_ID).exec();
  if (!doc) {
    doc = new RestaurantSettings({
      _id: SETTINGS_ID,
      name: 'Restora',
      timezone: 'Asia/Colombo',
      currency: 'LKR',
      bookingHours: [],
    });
  }

  if (input.name !== undefined) doc.name = input.name;
  if (input.timezone !== undefined) doc.timezone = input.timezone;
  if (input.currency !== undefined) doc.currency = input.currency;
  if (input.bookingHours !== undefined) {
    doc.bookingHours.splice(0, doc.bookingHours.length, ...input.bookingHours);
  }
  if (input.defaultVisitMinutes !== undefined) doc.defaultVisitMinutes = input.defaultVisitMinutes;
  if (input.minReservationMinutes !== undefined) doc.minReservationMinutes = input.minReservationMinutes;
  if (input.maxReservationMinutes !== undefined) doc.maxReservationMinutes = input.maxReservationMinutes;
  if (input.noShowWarningMinutes !== undefined) doc.noShowWarningMinutes = input.noShowWarningMinutes;
  if (input.noShowCancelMinutes !== undefined) doc.noShowCancelMinutes = input.noShowCancelMinutes;
  if (input.freeSplitTurnSeconds !== undefined) doc.freeSplitTurnSeconds = input.freeSplitTurnSeconds;

  const saved = await doc.save();
  return formatSettings(saved);
}
