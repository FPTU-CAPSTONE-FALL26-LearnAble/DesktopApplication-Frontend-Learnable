// @vitest-environment node
import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { IpcMainInvokeEvent } from "electron";
import { LOCKDOWN_IPC } from "@shared/contracts/lockdown";
import { RESOURCE_IPC, type BlockedResource } from "@shared/contracts/resources";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
const listeners = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h), on: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => listeners.set(n, h) } }));
import { admissionSource, admittedAttempt, createBridge } from "../lockdown/test-bridge";
import { createResourcePolicy } from "./resource-policy";
import { closeViewsWithRestriction, createResourceViews } from "./resource-views";
import { registerResourceHandlers } from "./ipc";

const navigation = { resources: ["https://docs.learnable.test/exam/"], api: ["https://api.learnable.test/v1/"] };

async function setup() {
  // Admission waits on the test so the exam can be observed in Admitting before it goes Active.
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const b = await createBridge(handlers, { navigation, admission: admissionSource({ admit: async () => { await gate; return admittedAttempt(); } }) });
  const created: { url?: string; closed: boolean }[] = [];
  const views = createResourceViews({
    canOpen: () => b.lockdown.state().phase === "Active",
    policy: () => createResourcePolicy(b.lockdown.navigation() ?? { app: [], resources: [], api: [], media: [], authentication: [] }, { appUrl: "file:///app/index.html" }),
    create: () => { const view = { url: undefined as string | undefined, closed: false }; created.push(view); return { load: async (url: string) => { view.url = url; }, close: () => { view.closed = true; } }; },
    report: (kind, url) => b.lockdown.blocked(kind, url),
  });
  closeViewsWithRestriction(b.lockdown, views);
  const window = { isDestroyed: () => false, webContents: b.event.sender } as never;
  registerResourceHandlers(b.lockdown, views, () => window, "file:///app/index.html");
  const subscribed: BlockedResource[] = [];
  listeners.get(RESOURCE_IPC.subscribe)!(b.event);
  (b.frame as { send: unknown }).send = (_channel: string, blocked: BlockedResource) => { subscribed.push(blocked); };
  const entering = b.enter();
  await vi.waitFor(async () => expect((await b.state()).phase).toBe("Admitting"));
  const s = await b.state();
  const open = (url: string, extra: object = {}, event = b.event) => handlers.get(RESOURCE_IPC.open)!(event, { requestId: randomUUID(), lockdownId: s.lockdownId, url, ...extra });
  const admit = () => { release(); return entering; };
  return { b, s, created, open, admit, subscribed, views };
}

describe("approved resource views through the desktop bridge", () => {
  it("opens an approved resource only while the exam is active", async () => {
    const t = await setup();
    expect(await t.open("https://docs.learnable.test/exam/guide")).toMatchObject({ ok: true, open: false });
    await t.admit();
    expect(await t.open("https://docs.learnable.test/exam/guide?lang=en")).toEqual({ ok: true, open: true });
    expect(t.created).toEqual([{ url: "https://docs.learnable.test/exam/guide?lang=en", closed: false }]);
  });
  it.each([
    "https://docs.learnable.test.evil.example/exam/", "https://docs.learnable.test/examination", "https://docs.learnable.test/exam/..%2fadmin",
    "https://api.learnable.test/v1/exams", "http://docs.learnable.test/exam/", "https://u:p@docs.learnable.test/exam/", "javascript:alert(1)", "ms-settings:privacy",
  ])("refuses %s and records a redacted block", async url => {
    const t = await setup(); await t.admit();
    expect(await t.open(url)).toEqual({ ok: true, open: false });
    expect(t.created).toEqual([]);
    expect(t.b.lockdown.observations().filter(o => o.type === "navigation.blocked")).toHaveLength(1);
    expect(JSON.stringify(t.b.lockdown.observations())).not.toMatch(/secret|u:p/);
  });
  it("redacts credentials, query and fragment in observations and UI feedback", async () => {
    const t = await setup(); await t.admit();
    await t.open("https://user:secret@evil.example/path?token=secret#frag");
    expect(t.b.lockdown.observations().at(-1)).toMatchObject({ type: "navigation.blocked", source: "main", metadata: { kind: "navigation", label: "https://evil.example/path" } });
    expect(JSON.stringify(t.b.lockdown.observations())).not.toContain("secret");
    expect(JSON.stringify(t.subscribed)).not.toContain("secret");
    expect(t.subscribed).toEqual([{ id: 1, kind: "navigation", label: "https://evil.example/path" }]);
  });
  it("denies the resource view's own web contents and unrelated callers", async () => {
    const t = await setup(); await t.admit();
    const viewFrame = { url: "https://docs.learnable.test/exam/guide", send: vi.fn() };
    const viewEvent = { sender: { mainFrame: viewFrame }, senderFrame: viewFrame } as unknown as IpcMainInvokeEvent;
    expect(await t.open("https://docs.learnable.test/exam/guide", {}, viewEvent)).toEqual({ ok: false, error: "DENIED" });
    expect(() => handlers.get(LOCKDOWN_IPC.state)!(viewEvent)).toThrow("Untrusted renderer request");
    const childFrame = { url: t.b.frame.url, send: vi.fn() };
    expect(await t.open("https://docs.learnable.test/exam/guide", {}, { ...t.b.event, senderFrame: childFrame } as never)).toEqual({ ok: false, error: "DENIED" });
    expect(t.created).toEqual([]);
  });
  it("cannot be widened by renderer requests", async () => {
    const t = await setup(); await t.admit();
    expect(await t.open("https://evil.example/", { rules: ["https://evil.example/"] })).toEqual({ ok: false, error: "DENIED" });
    expect(await t.open("https://evil.example/", { lockdownId: randomUUID() })).toEqual({ ok: false, error: "DENIED" });
    expect(await t.open("https://evil.example/")).toEqual({ ok: true, open: false });
  });
  it.each(["emergency", "suspension", "release"])("closes the view on %s", async how => {
    const t = await setup(); await t.admit();
    await t.open("https://docs.learnable.test/exam/guide");
    if (how === "suspension") t.b.lockdown.observe("required-input-control-failed", true);
    else if (how === "emergency") await t.b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: t.s.lockdownId });
    else t.b.demo.exit(t.b.demo.state().sessionId);
    expect(t.created[0].closed).toBe(true);
    expect(t.views.isOpen()).toBe(false);
    expect(await t.open("https://docs.learnable.test/exam/guide")).toMatchObject({ open: false });
  });
  it("releases the held navigation rules with the session", async () => {
    const t = await setup(); await t.admit();
    expect(t.b.lockdown.navigation()).toMatchObject({ resources: navigation.resources });
    await t.b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: t.s.lockdownId });
    expect(t.b.lockdown.navigation()).toBeUndefined();
  });
  it("closes explicitly on request", async () => {
    const t = await setup(); await t.admit();
    await t.open("https://docs.learnable.test/exam/guide");
    expect(await handlers.get(RESOURCE_IPC.close)!(t.b.event, { requestId: randomUUID(), lockdownId: t.s.lockdownId })).toEqual({ ok: true, open: false });
    expect(t.created[0].closed).toBe(true);
  });
});
