import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { readFileSync } from "node:fs";

// Vitest không đọc electron.vite.config.ts — config test riêng, cùng alias.
// §8.3: desktop chạy lại đúng bộ test của cây sync sau mỗi lần sync.
export default defineConfig({
  plugins: [react()],
  define: {
    __ATTEMPT_PROVIDER_CASES__: readFileSync(process.env.LEARNABLE_ATTEMPT_CONTRACT_CASES ?? path.resolve(__dirname, "src/renderer/test/contracts/attempt.provider.json"), "utf8"),
    __ENTRY_PROVIDER_CASES__: readFileSync(process.env.LEARNABLE_ENTRY_CONTRACT_CASES ?? path.resolve(__dirname, "src/renderer/test/contracts/entry.provider.json"), "utf8"),
    __SCHEDULE_PROVIDER_CASES__: readFileSync(process.env.LEARNABLE_SCHEDULE_CONTRACT_CASES ?? path.resolve(__dirname, "src/renderer/test/contracts/schedules.provider.json"), "utf8"),
    __AUTH_PROVIDER_CASES__: readFileSync(process.env.LEARNABLE_AUTH_CONTRACT_CASES ?? path.resolve(__dirname, "src/renderer/test/contracts/auth.provider.json"), "utf8"),
    __SESSION_PROVIDER_CASES__: readFileSync(process.env.LEARNABLE_SESSION_CONTRACT_CASES ?? path.resolve(__dirname, "src/renderer/test/contracts/session.provider.json"), "utf8"),
    __PASSWORD_PROVIDER_CASES__: readFileSync(process.env.LEARNABLE_PASSWORD_CONTRACT_CASES ?? path.resolve(__dirname, "src/renderer/test/contracts/password.provider.json"), "utf8"),
    __PREFERENCES_PROVIDER_CASES__: readFileSync(process.env.LEARNABLE_PREFERENCES_CONTRACT_CASES ?? path.resolve(__dirname, "src/renderer/test/contracts/preferences.provider.json"), "utf8"),
    __GESTURE_PROVIDER_CASES__: readFileSync(process.env.LEARNABLE_GESTURE_CONTRACT_CASES ?? path.resolve(__dirname, "src/renderer/test/contracts/gesture.provider.json"), "utf8"),
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src/renderer"),
        "@shared": path.resolve(__dirname, "src/shared"),
    },
  },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    setupFiles: ["src/renderer/test/setup.ts"],
    globals: true,
  },
});
