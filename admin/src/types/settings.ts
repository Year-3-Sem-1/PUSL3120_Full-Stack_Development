export interface WeeklyWindow {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

export interface RestaurantSettings {
  id: string;
  name: string;
  timezone: string;
  currency: "LKR";
  bookingHours: WeeklyWindow[];
  defaultVisitMinutes: number;
  minReservationMinutes: number;
  maxReservationMinutes: number;
  noShowWarningMinutes: number;
  noShowCancelMinutes: number;
  freeSplitTurnSeconds: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface UpdateRestaurantSettingsInput {
  name?: string;
  timezone?: string;
  currency?: "LKR";
  bookingHours?: WeeklyWindow[];
  defaultVisitMinutes?: number;
  minReservationMinutes?: number;
  maxReservationMinutes?: number;
  noShowWarningMinutes?: number;
  noShowCancelMinutes?: number;
  freeSplitTurnSeconds?: number;
}
