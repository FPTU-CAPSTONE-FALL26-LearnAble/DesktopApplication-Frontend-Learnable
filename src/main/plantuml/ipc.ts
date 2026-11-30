import { ipcMain } from "electron";
import type { AppWindow } from "../desktop-shell/app-window";
import { PLANTUML_IPC, plantUmlRenderRequestSchema, type PlantUmlRenderResponse } from "@shared/contracts/plantuml";
import { createRendererAuthorizer } from "../security/authorize-renderer";

/**
 * Draws PlantUML answers for the exam window. The renderer hands over the source only; the server is fixed at build
 * time. `render` is null when no server is configured: then nothing is sent anywhere.
 */
export function registerPlantUmlHandlers(render: ((source: string) => Promise<PlantUmlRenderResponse>) | null,
  getWindow: () => AppWindow | null, rendererUrl: string) {
  const authorize = createRendererAuthorizer(getWindow, rendererUrl);
  ipcMain.handle(PLANTUML_IPC.enabled, (event, ...args: unknown[]) => {
    try { authorize(event); return args.length === 0 && render !== null; } catch { return false; }
  });
  ipcMain.handle(PLANTUML_IPC.render, async (event, ...args: unknown[]): Promise<PlantUmlRenderResponse> => {
    try {
      authorize(event);
      if (!render || args.length !== 1) return { status: "unavailable" };
      return await render(plantUmlRenderRequestSchema.parse(args[0]).source);
    } catch { return { status: "unavailable" }; }
  });
}
