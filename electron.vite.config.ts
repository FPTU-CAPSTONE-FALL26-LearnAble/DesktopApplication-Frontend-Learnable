import { defineConfig, loadEnv } from "electron-vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { readFileSync } from "node:fs";
import { httpConnectSources, parseHttpHosts } from "./src/main/preflight/api-root";

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, __dirname, "VITE_");
  const httpHosts = command === "serve" ? parseHttpHosts(env.VITE_DEV_HTTP_API_HOSTS) : [];
  return {
    main: {
      // Development trust is replaced with an empty literal in every production build.
      define: {
        // Absolute HTTPS backend root for main-owned calls. A relative or disallowed value is reported at startup.
        __API_BASE_URL__: JSON.stringify(env.VITE_API_BASE_URL ?? ""),
        // Hosts main may reach over plain HTTP. Like the trust keys, an empty literal in every production build.
        __HTTP_API_HOSTS__: JSON.stringify(command === "serve" ? { "development-http-only": httpHosts } : {}),
        // Development-only opt-in to run real-schedule lockdown under the 5-minute demo recovery profile; empty in every production build.
        __DEV_SCHEDULE_PROFILE__: JSON.stringify(command === "serve" ? (env.VITE_DEV_SCHEDULE_PROFILE ?? "") : ""),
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
        name: "development-connect-csp",
        // The policy fixture, plus the hosts the exam window may sign in to over HTTP in development.
        transformIndexHtml: (html: string) => html.replace("connect-src 'self' ws: https:", ["connect-src 'self' ws: https: http://127.0.0.1:4319", ...httpConnectSources(httpHosts)].join(" ")),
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
  };
});
