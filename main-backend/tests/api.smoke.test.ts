import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config/env.js";

const app = createApp(loadConfig());

describe("Restora API Smoke Tests", () => {
  it("GET /health/live returns 200", async () => {
    const res = await request(app).get("/health/live");
    expect(res.status).toBe(200);
  });

  it("GET /health/ready responds", async () => {
    const res = await request(app).get("/health/ready");
    expect([200, 503]).toContain(res.status);
  });

  it("GET /api/admin/settings rejects unauthenticated requests", async () => {
    const res = await request(app).get("/api/admin/settings");
    expect([401, 403]).toContain(res.status);
  });

  it("POST /api/auth/login rejects missing credentials with 400", async () => {
    const res = await request(app).post("/api/auth/login").send({});
    expect(res.status).toBe(400);
  }, 15000);
});
