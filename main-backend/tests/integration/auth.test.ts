import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { loadConfig } from "../../src/config/env.js";
import * as adminService from "../../src/services/admin.js";
import * as settingsService from "../../src/services/settings.js";

const app = createApp(loadConfig());

describe("Admin & Settings Routes - Integration Tests", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects unauthenticated requests to /api/admin/settings and /api/admin/staff", async () => {
    const settingsRes = await request(app).get("/api/admin/settings");
    const staffRes = await request(app).get("/api/admin/staff");
    const customersRes = await request(app).get("/api/admin/customers");

    expect([401, 403]).toContain(settingsRes.status);
    expect([401, 403]).toContain(staffRes.status);
    expect([401, 403]).toContain(customersRes.status);
  });

  it("validates settings service and admin service exports are wired", () => {
    expect(settingsService.getRestaurantSettings).toBeTypeOf("function");
    expect(settingsService.updateRestaurantSettings).toBeTypeOf("function");
    expect(adminService.listStaff).toBeTypeOf("function");
    expect(adminService.listCustomers).toBeTypeOf("function");
  });
});