// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import type { BrowserWindow, IpcMainInvokeEvent } from "electron";
import { DEMO_IPC } from "@shared/contracts/demo-recovery";
import { createDemoRecovery } from "./coordinator";
import { registerDemoHandlers } from "./ipc";

const handlers = vi.hoisted(() => new Map<string, (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (name: string, handler: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown) => handlers.set(name, handler) } }));
const frame = { url: "file:///app/index.html#/demo" };
const contents = { mainFrame: frame };
const event = { sender: contents, senderFrame: frame } as unknown as IpcMainInvokeEvent;
const window = { isDestroyed: () => false, webContents: contents } as unknown as BrowserWindow;
beforeEach(() => { handlers.clear(); frame.url = "file:///app/index.html#/demo"; });
function bridge(rendererUrl = "file:///app/index.html") {
  const demo = createDemoRecovery({ now: () => 0, registerEscape: () => true, unregisterEscape: () => {}, launch: async () => ({ release() {} }) });
  registerDemoHandlers(demo, () => window, rendererUrl);
  return (channel: string, ...args: unknown[]) => handlers.get(channel)!(event, ...args);
}
it.each(["http://student@localhost:5173/index.html", "http://student:secret@localhost:5173/index.html", "http://localhost:5173/index.html?changed=true", "invalid-url"])("denies an untrusted demo document: %s", url => {
  const invoke = bridge("http://localhost:5173/index.html");
  frame.url = url;
  expect(() => invoke(DEMO_IPC.start)).toThrow("Untrusted");
});
it("public start/state/exit reaches the real lifecycle and preserves the lease across route changes", async () => {
  const invoke = bridge();
  const active = await invoke(DEMO_IPC.start) as { sessionId: string; deadline: number };
  frame.url = "file:///app/index.html#/another-route";
  expect(await invoke(DEMO_IPC.start)).toEqual(active);
  expect(invoke(DEMO_IPC.state)).toMatchObject({ phase: "active", deadline: 21_600_000 });
  expect(invoke(DEMO_IPC.exit, active.sessionId)).toMatchObject({ phase: "released", reason: "emergency-exit" });
  expect(invoke(DEMO_IPC.exit, active.sessionId)).not.toHaveProperty("receipt");
});
it("denies foreign windows, subframes, documents, oversized payloads and stale sessions", () => {
  const invoke = bridge();
  const state = handlers.get(DEMO_IPC.state)!;
  expect(() => state({ ...event, sender: {} } as IpcMainInvokeEvent)).toThrow("Untrusted");
  expect(() => state({ ...event, senderFrame: { url: frame.url } } as IpcMainInvokeEvent)).toThrow("Untrusted");
  frame.url = "file:///other/index.html";
  expect(() => invoke(DEMO_IPC.start)).toThrow("Untrusted");
  frame.url = "file:///app/index.html";
  expect(() => invoke(DEMO_IPC.start, "x".repeat(100000))).toThrow("Invalid");
  expect(() => invoke(DEMO_IPC.exit, "x".repeat(36))).toThrow("Invalid");
});
