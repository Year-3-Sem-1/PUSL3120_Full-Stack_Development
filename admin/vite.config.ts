import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const apiTarget = env.VITE_API_TARGET || "http://localhost:3000";
  const port = Number.parseInt(env.VITE_DEV_PORT ?? "", 10) || 5173;

  return {
    plugins: [react(), tailwindcss()],
    test: {
      environment: "jsdom",
      globals: true,
      setupFiles: "./src/tests/setup.ts",
      include: ["src/**/*.test.{ts,tsx}"],
      clearMocks: true,
      restoreMocks: true,
      testTimeout: 15_000,
    },
    server: {
      port,
      // Fail fast instead of silently moving to another port; the API's origin
      // allow-list and the frontend's proxy expectations depend on this port.
      strictPort: true,
      proxy: {
        "/api": {
          target: apiTarget,
          changeOrigin: true,
          // The API validates the Origin header against APP_ORIGIN. During local
          // development the admin app presents the API origin.
          configure: (proxy) => {
            proxy.on("proxyReq", (proxyRequest) => {
              proxyRequest.setHeader("origin", apiTarget);
            });
          },
        },
      },
    },
  };
});
