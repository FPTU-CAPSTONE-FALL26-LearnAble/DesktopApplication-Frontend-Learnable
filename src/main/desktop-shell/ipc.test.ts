// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { IPC } from "@shared/contracts/desktop-api";

const electron = vi.hoisted(() => ({ on: vi.fn(), fromWebContents: vi.fn() }));
vi.mock("electron", () => ({ ipcMain: { on: electron.on }, BrowserWindow: { fromWebContents: electron.fromWebContents } }));
beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); });

describe("desktop exam IPC", () => {
  it("registers channels once, blocks active exam close, then releases it", async () => {
    const window = new EventEmitter();
    electron.fromWebContents.mockReturnValue(window);
    const { registerIpcHandlers } = await import("./ipc");
    registerIpcHandlers(); registerIpcHandlers();
    expect(electron.on.mock.calls.map(([channel]) => channel)).toEqual([IPC.examStarted, IPC.examSubmitted, IPC.cameraState]);
    const handler = (channel: string) => electron.on.mock.calls.find(([name]) => name === channel)![1];
    handler(IPC.examStarted)({ sender: {} });
    handler(IPC.examStarted)({ sender: {} });
    expect(window.listenerCount("close")).toBe(1);
    const preventDefault = vi.fn();
    window.emit("close", { preventDefault });
    expect(preventDefault).toHaveBeenCalledOnce();
    handler(IPC.examSubmitted)({ sender: {} });
    expect(window.listenerCount("close")).toBe(0);
    window.emit("close", { preventDefault });
    expect(preventDefault).toHaveBeenCalledOnce();
  });
});
