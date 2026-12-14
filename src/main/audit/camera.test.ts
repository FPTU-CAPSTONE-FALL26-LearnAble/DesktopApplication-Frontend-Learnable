// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import type { IpcMainEvent } from "electron";
import { IPC } from "@shared/contracts/desktop-api";
import { createAuditStore, type AuditFiles } from "./store";

const listeners = vi.hoisted(() => new Map<string, (event: IpcMainEvent, ...args: unknown[]) => void>());
vi.mock("electron", () => ({ ipcMain: { on: (channel: string, listener: (event: IpcMainEvent, ...args: unknown[]) => void) => listeners.set(channel, listener) } }));
const { registerCameraAudit } = await import("./camera");

const RENDERER = "http://localhost:5173/";
function memoryFiles(): AuditFiles {
  const files = new Map<string, string>();
  return {
    list: () => [...files].map(([name, text]) => ({ name, bytes: Buffer.byteLength(text) })),
    read: name => files.get(name),
    append: (name, text) => { files.set(name, (files.get(name) ?? "") + text); },
    write: (name, text) => { files.set(name, text); },
    remove: name => { files.delete(name); },
  };
}
function setup() {
  const contents = { mainFrame: { url: RENDERER } };
  const window = { isDestroyed: () => false, webContents: contents };
  let wall = Date.UTC(2026, 10, 13), mono = 0;
  const audit = createAuditStore(memoryFiles(), { now: () => wall, monotonicNow: () => mono });
  registerCameraAudit({
    audit, getWindow: () => window as never, rendererUrl: RENDERER,
    bindings: () => ({ lockdownId: "lock-1", sessionId: "session-1", attemptId: "attempt-1", policyId: "policy-1", policyVersion: 2 }),
    now: () => mono,
  });
  const trusted = { sender: contents, senderFrame: contents.mainFrame } as unknown as IpcMainEvent;
  const send = (state: unknown, event: IpcMainEvent = trusted) => listeners.get(IPC.cameraState)!(event, state);
  const events = () => audit.snapshot().events;
  return { send, events, advance: (ms: number) => { wall += ms; mono += ms; } };
}
beforeEach(() => listeners.clear());

it("records camera on and off in the local audit, bound to the admitted attempt", () => {
  const { send, events } = setup();
  send("on"); send("off");
  expect(events().map(({ type, source, severity, sessionId, attemptId, lockdownId, policyId, metadata }) => ({ type, source, severity, sessionId, attemptId, lockdownId, policyId, metadata })))
    .toEqual([
      { type: "camera.on", source: "renderer", severity: "info", sessionId: "session-1", attemptId: "attempt-1", lockdownId: "lock-1", policyId: "policy-1", metadata: undefined },
      { type: "camera.off", source: "renderer", severity: "info", sessionId: "session-1", attemptId: "attempt-1", lockdownId: "lock-1", policyId: "policy-1", metadata: undefined },
    ]);
});

it("drops an initial or repeated off but keeps a repeated on, which a renderer reload can produce", () => {
  const { send, events } = setup();
  send("off"); send("on"); send("on"); send("off"); send("off");
  expect(events().map(e => e.type)).toEqual(["camera.on", "camera.on", "camera.off"]);
});

it("ignores reports from an untrusted frame or with an unknown state", () => {
  const { send, events } = setup();
  send("on", { sender: {}, senderFrame: { url: RENDERER } } as unknown as IpcMainEvent);
  send("blinking"); send({ state: "on" });
  expect(events()).toEqual([]);
});

it("bounds how many camera changes one minute can add, so a looping renderer cannot evict other audit events", () => {
  const { send, events, advance } = setup();
  for (let i = 0; i < 100; i++) { send("on"); send("off"); }
  const burst = events().length;
  expect(burst).toBeLessThanOrEqual(30);
  advance(60_000);
  send("on");
  expect(events().length).toBe(burst + 1);
});
