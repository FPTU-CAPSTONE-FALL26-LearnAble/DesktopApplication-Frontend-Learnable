// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserWindow, IpcMainInvokeEvent } from "electron";
import { IPC, MAX_TOKEN_LENGTH } from "@shared/contracts/desktop-api";

const handle = vi.hoisted(() => vi.fn());
vi.mock("electron", () => ({ ipcMain: { handle } }));
beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); });

async function setup() {
  const vault = { read: vi.fn(async () => "stored"), write: vi.fn(async () => {}), clear: vi.fn(async () => {}) };
  const frame = { url: "file:///app/out/renderer/index.html#/dang-nhap" };
  const sender = { mainFrame: frame };
  const window = { isDestroyed: () => false, webContents: sender };
  const getWindow = () => window as unknown as BrowserWindow;
  const { registerTokenHandlers } = await import("./ipc");
  registerTokenHandlers(vault, getWindow, "file:///app/out/renderer/index.html");
  const event = { sender, senderFrame: frame } as unknown as IpcMainInvokeEvent;
  const call = (channel: string, target = event, ...args: unknown[]) => handle.mock.calls.find(([name]) => name === channel)![1](target, ...args);
  return { vault, frame, event, call, register: () => registerTokenHandlers(vault, getWindow, "file:///app/out/renderer/index.html") };
}
describe("token IPC", () => {
  it("registers exactly three narrow handlers once and forwards authorized calls", async () => {
    const { vault, call, register } = await setup();
    register();
    expect(handle).toHaveBeenCalledTimes(3);
    await expect(call(IPC.tokenRead)).resolves.toBe("stored");
    await call(IPC.tokenWrite, undefined, "test-token");
    await call(IPC.tokenClear);
    expect(vault.write).toHaveBeenCalledWith("test-token");
    expect(vault.clear).toHaveBeenCalledOnce();
  });
  it("rejects wrong sender, child frames, changed file and malformed frame URL", async () => {
    const { vault, frame, event, call } = await setup();
    expect(() => call(IPC.tokenRead, { ...event, sender: {} } as IpcMainInvokeEvent)).toThrow("Untrusted");
    expect(() => call(IPC.tokenRead, { ...event, senderFrame: { url: frame.url } } as IpcMainInvokeEvent)).toThrow("Untrusted");
    frame.url = "file:///app/other.html";
    expect(() => call(IPC.tokenRead)).toThrow("Untrusted");
    frame.url = "file://foreign-host/app/out/renderer/index.html";
    expect(() => call(IPC.tokenRead)).toThrow("Untrusted");
    frame.url = "https://example.com/app/out/renderer/index.html";
    expect(() => call(IPC.tokenRead)).toThrow("Untrusted");
    frame.url = "not-a-url";
    expect(() => call(IPC.tokenRead)).toThrow("Untrusted");
    expect(vault.read).not.toHaveBeenCalled();
  });
  it("rejects empty, oversized, nonstring and surplus payloads", async () => {
    const { vault, event, call } = await setup();
    for (const payload of ["", "x".repeat(MAX_TOKEN_LENGTH + 1), null, {}, 10]) {
      expect(() => call(IPC.tokenWrite, event, payload)).toThrow("Invalid token write");
    }
    expect(() => call(IPC.tokenWrite, event, "ok", "extra")).toThrow("Invalid token write");
    expect(() => call(IPC.tokenRead, event, "path")).toThrow("Invalid token read");
    expect(() => call(IPC.tokenClear, event, "path")).toThrow("Invalid token clear");
    expect(vault.write).not.toHaveBeenCalled();
  });
});
