// Builds main and preload in development mode (plain HTTP to the mock backend is allowed) and serves the renderer,
// as `npm run dev` does, but leaves starting Electron to Playwright.
import { build, createServer } from "vite";
import { resolveConfig } from "electron-vite";

export async function startDevRenderer(root) {
  process.env.NODE_ENV_ELECTRON_VITE = "development";
  process.chdir(root);
  const { config } = await resolveConfig({ root, logLevel: "warn" }, "serve", "development");
  await build(config.main);
  await build(config.preload);
  const server = await createServer(config.renderer);
  await server.listen();
  // The real port: Vite takes the next free one when another project already uses the configured port.
  return { url: `http://localhost:${server.httpServer.address().port}`, close: () => server.close() };
}
