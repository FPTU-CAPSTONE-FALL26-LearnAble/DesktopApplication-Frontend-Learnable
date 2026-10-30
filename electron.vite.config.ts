import { defineConfig } from "electron-vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

export default defineConfig({
  main: {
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
    plugins: [react(), tailwindcss()],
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
});
