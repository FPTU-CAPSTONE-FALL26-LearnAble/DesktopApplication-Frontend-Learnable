import { defineConfig, loadEnv } from "electron-vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { readFileSync } from "node:fs";

export default defineConfig(({ command, mode }) => ({
  main: {
    // Development trust is replaced with an empty literal in every production build.
    define: {
      // Absolute HTTPS backend root for main-owned reads. A relative or insecure value leaves schedule review unavailable.
      __API_BASE_URL__: JSON.stringify(loadEnv(mode, __dirname, "VITE_").VITE_API_BASE_URL ?? ""),
      __STAFF_KEYS__: JSON.stringify(command === "serve" ? { "staff-development-only": readFileSync(path.resolve(__dirname, "fixtures/staff-issuer/public.pem"), "utf8") } : {}),
      __POLICY_KEYS__: JSON.stringify(command === "serve" ? { "development-only": readFileSync(path.resolve(__dirname, "fixtures/policy-service/public.pem"), "utf8") } : {}),
    },
    resolve: { alias: { "@shared": path.resolve(__dirname, "src/shared") } },
    build: { outDir: "out/main" },
  },
  preload: {
    resolve: { alias: { "@shared": path.resolve(__dirname, "src/shared") } },
    // Sandboxed Electron preloads must use CommonJS even though main is ESM.
    build: {
      outDir: "out/preload",
      rollupOptions: {
        output: { format: "cjs", entryFileNames: "index.cjs", inlineDynamicImports: true },
      },
    },
  },
  renderer: {
    root: "src/renderer",
    publicDir: "public",
    plugins: [react(), tailwindcss(), ...(command === "serve" ? [{
      name: "development-policy-fixture-csp",
      transformIndexHtml: (html: string) => html.replace("connect-src 'self' ws: https:", "connect-src 'self' ws: https: http://127.0.0.1:4319"),
    }] : [])],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "src/renderer"),
        "@shared": path.resolve(__dirname, "src/shared"),
      },
    },
    build: {
      outDir: "out/renderer",
      rollupOptions: {
        input: path.resolve(__dirname, "src/renderer/index.html"),
      },
    },
  },
}));
