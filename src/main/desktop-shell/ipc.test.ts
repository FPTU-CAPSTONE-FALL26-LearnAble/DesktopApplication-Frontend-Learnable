// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { IPC } from "@shared/contracts/desktop-api";
const electron = vi.hoisted(() => ({ on: vi.fn() }));
vi.mock("electron", () => ({ ipcMain: { on: electron.on } }));
beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); });
it("keeps legacy renderer notifications inert during restriction-free recovery development", async () => {
  const { registerIpcHandlers } = await import("./ipc");
  registerIpcHandlers(); registerIpcHandlers();
  expect(electron.on.mock.calls.map(([channel]) => channel)).toEqual([IPC.examStarted, IPC.examSubmitted, IPC.cameraState]);
  for (const [, handler] of electron.on.mock.calls) expect(() => handler({ sender: {} })).not.toThrow();
});
