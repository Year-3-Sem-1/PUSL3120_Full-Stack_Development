import { afterEach, describe, expect, it, vi } from "vitest";
import { RestaurantSettings } from "../../src/model/accounts.js";
import {
  adminCustomer,
  adminStaffUser,
  getCustomerById,
  getStaffById,
} from "../../src/services/admin.js";
import {
  getRestaurantSettings,
  updateRestaurantSettings,
} from "../../src/services/settings.js";
import {
  listCustomersQuerySchema,
  listStaffQuerySchema,
  updateCustomerSchema,
  updateStaffSchema,
} from "../../src/validators/admin.js";
import { updateSettingsSchema } from "../../src/validators/settings.js";

describe("Admin & Settings Validators - Unit Tests", () => {
  describe("updateSettingsSchema", () => {
    it("accepts valid settings update fields and timezone/currency constraints", () => {
      const parsed = updateSettingsSchema.parse({
        name: "Restora Colombo",
        timezone: "Asia/Colombo",
        currency: "LKR",
        bookingHours: [{ weekday: 1, startMinute: 540, endMinute: 1320 }],
        defaultVisitMinutes: 90,
        minReservationMinutes: 30,
        maxReservationMinutes: 180,
        noShowWarningMinutes: 10,
        noShowCancelMinutes: 20,
        freeSplitTurnSeconds: 30,
      });

      expect(parsed.name).toBe("Restora Colombo");
      expect(parsed.currency).toBe("LKR");
    });

    it("rejects invalid timezone or non-LKR currency", () => {
      expect(() =>
        updateSettingsSchema.parse({ timezone: "Invalid/Timezone" }),
      ).toThrow();
      expect(() => updateSettingsSchema.parse({ currency: "USD" })).toThrow();
    });

    it("rejects when endMinute <= startMinute in bookingHours", () => {
      expect(() =>
        updateSettingsSchema.parse({
          bookingHours: [{ weekday: 0, startMinute: 600, endMinute: 600 }],
        }),
      ).toThrow();
    });

    it("rejects maxReservationMinutes < minReservationMinutes", () => {
      expect(() =>
        updateSettingsSchema.parse({
          minReservationMinutes: 120,
          maxReservationMinutes: 60,
        }),
      ).toThrow();
    });

    it("rejects noShowCancelMinutes <= noShowWarningMinutes", () => {
      expect(() =>
        updateSettingsSchema.parse({
          noShowWarningMinutes: 15,
          noShowCancelMinutes: 15,
        }),
      ).toThrow();
    });
  });

  describe("Admin Validators (Staff & Customer)", () => {
    it("applies default pagination and status values for listStaffQuerySchema and listCustomersQuerySchema", () => {
      const staffQuery = listStaffQuerySchema.parse({});
      expect(staffQuery).toEqual({
        status: "all",
        search: undefined,
        page: 1,
        limit: 20,
        role: undefined,
      });

      const customerQuery = listCustomersQuerySchema.parse({
        page: "2",
        limit: "10",
      });
      expect(customerQuery.page).toBe(2);
      expect(customerQuery.limit).toBe(10);
    });

    it("rejects empty updateStaffSchema and updateCustomerSchema objects", () => {
      expect(() => updateStaffSchema.parse({})).toThrow();
      expect(() => updateCustomerSchema.parse({})).toThrow();
    });

    it("accepts valid updateCustomerSchema with noShowCount", () => {
      const parsed = updateCustomerSchema.parse({ noShowCount: 2 });
      expect(parsed.noShowCount).toBe(2);
    });
  });
});

describe("Admin & Settings Services - Unit Tests", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("formats staff and customer records consistently", () => {
    const now = new Date("2026-12-12T00:00:00.000Z");
    const staffDto = adminStaffUser({
      _id: "507f1f77bcf86cd799439011",
      name: "Chef Kasun",
      email: "kasun@restora.lk",
      phone: null,
      role: "kitchen",
      disabledAt: null,
      createdAt: now,
      updatedAt: now,
    });
    expect(staffDto.id).toBe("507f1f77bcf86cd799439011");
    expect(staffDto.role).toBe("kitchen");

    const customerDto = adminCustomer({
      _id: "507f1f77bcf86cd799439012",
      name: "Nimali",
      email: "nimali@example.com",
      phone: "+94771234567",
      noShowCount: 1,
      disabledAt: null,
      createdAt: now,
      updatedAt: now,
    });
    expect(customerDto.noShowCount).toBe(1);
  });

  it("throws 400 INVALID_ID when given a non-ObjectId string", async () => {
    await expect(getStaffById("not-a-valid-id")).rejects.toMatchObject({
      status: 400,
      code: "INVALID_ID",
    });
    await expect(getCustomerById("not-a-valid-id")).rejects.toMatchObject({
      status: 400,
      code: "INVALID_ID",
    });
  });

  it("returns existing restaurant settings when found", async () => {
    const mockDoc = {
      _id: "restaurant",
      name: "Restora",
      timezone: "Asia/Colombo",
      currency: "LKR" as const,
      bookingHours: [{ weekday: 1, startMinute: 540, endMinute: 1200 }],
      defaultVisitMinutes: 90,
      minReservationMinutes: 30,
      maxReservationMinutes: 180,
      noShowWarningMinutes: 10,
      noShowCancelMinutes: 20,
      freeSplitTurnSeconds: 30,
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
      updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    };

    vi.spyOn(RestaurantSettings, "findById").mockReturnValue({
      exec: vi.fn().mockResolvedValue(mockDoc),
    } as never);

    const result = await getRestaurantSettings();
    expect(result.id).toBe("restaurant");
    expect(result.timezone).toBe("Asia/Colombo");
    expect(result.bookingHours).toHaveLength(1);
  });

  it("creates default restaurant settings when none exist", async () => {
    const createdDoc = {
      _id: "restaurant",
      name: "Restora",
      timezone: "Asia/Colombo",
      currency: "LKR" as const,
      bookingHours: [],
      defaultVisitMinutes: 90,
      minReservationMinutes: 30,
      maxReservationMinutes: 180,
      noShowWarningMinutes: 10,
      noShowCancelMinutes: 20,
      freeSplitTurnSeconds: 30,
    };

    vi.spyOn(RestaurantSettings, "findById").mockReturnValue({
      exec: vi.fn().mockResolvedValue(null),
    } as never);
    vi.spyOn(RestaurantSettings, "create").mockResolvedValue(createdDoc as never);

    const result = await getRestaurantSettings();
    expect(result.name).toBe("Restora");
    expect(result.defaultVisitMinutes).toBe(90);
  });

  it("updates and saves restaurant settings", async () => {
    const saveMock = vi.fn().mockResolvedValue({
      _id: "restaurant",
      name: "Restora Updated",
      timezone: "Asia/Colombo",
      currency: "LKR" as const,
      bookingHours: [],
      defaultVisitMinutes: 120,
      minReservationMinutes: 30,
      maxReservationMinutes: 180,
      noShowWarningMinutes: 10,
      noShowCancelMinutes: 20,
      freeSplitTurnSeconds: 30,
    });

    const existingDoc = {
      _id: "restaurant",
      name: "Restora",
      timezone: "Asia/Colombo",
      currency: "LKR" as const,
      bookingHours: [],
      defaultVisitMinutes: 90,
      minReservationMinutes: 30,
      maxReservationMinutes: 180,
      noShowWarningMinutes: 10,
      noShowCancelMinutes: 20,
      freeSplitTurnSeconds: 30,
      save: saveMock,
    };

    vi.spyOn(RestaurantSettings, "findById").mockReturnValue({
      exec: vi.fn().mockResolvedValue(existingDoc),
    } as never);

    const updated = await updateRestaurantSettings({
      name: "Restora Updated",
      defaultVisitMinutes: 120,
    });

    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(updated.name).toBe("Restora Updated");
    expect(updated.defaultVisitMinutes).toBe(120);
  });
});