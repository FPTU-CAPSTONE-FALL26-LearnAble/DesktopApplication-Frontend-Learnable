// @vitest-environment node
import { EventEmitter } from "node:events";
import { expect, it, vi } from "vitest";
import { capabilities, type Policy } from "@shared/contracts/preflight";
import { applySurfaceControls, type SurfacePorts } from "./controls";

function policy(clipboard: Partial<Policy["clipboard"]> = {}, required: string[] = []): Policy {
  return { scheduleId: "e", enrollmentId: "n", candidateId: "c", schemaVersion: 2, authority: "main-local", purpose: "exam-policy", policyId: "p", version: 1, issuedAt: 0, expiresAt: 1, challenge: "a".repeat(64), profile: "demo",
    navigation: { app: [], resources: [], api: [], media: [], authentication: [] }, capabilities: capabilities.map(id => ({ id, required: required.includes(id) })),
    forbiddenApplications: [], approvedAssistiveTools: [], clipboard: { clearOnEntry: true, allowCopy: false, allowPaste: false, accommodation: "", ...clipboard },
    exit: { staffAuthorizationRequired: true, emergencyDemoExit: true, maxDemoSeconds: 300 } };
}
function setup(overrides: Partial<SurfacePorts> = {}) {
  const contents = Object.assign(new EventEmitter(), { insertCSS: vi.fn(async () => "css-key"), removeInsertedCSS: vi.fn(async () => {}), closeDevTools: vi.fn(), isDevToolsOpened: () => false });
  const ports = { clipboard: { clear: vi.fn() }, window: { setContentProtection: vi.fn(), isDestroyed: () => false }, contents, report: vi.fn(), packaged: true, debugSwitches: () => [], ...overrides } as SurfacePorts & { report: ReturnType<typeof vi.fn> };
  const key = (k: string, mods: Record<string, boolean> = {}) => { const event = { preventDefault: vi.fn() }; contents.emit("before-input-event", event, { type: "keyDown", key: k, control: false, shift: false, alt: false, meta: false, ...mods }); return event.preventDefault.mock.calls.length > 0; };
  return { ports, contents, key };
}

it("clears the current clipboard once at arming and enables capture exclusion, reporting honest coverage", async () => {
  const { ports } = setup();
  const result = await applySurfaceControls(policy(), ports);
  expect(ports.clipboard.clear).toHaveBeenCalledTimes(1);
  expect(ports.window.setContentProtection).toHaveBeenCalledWith(true);
  expect(result.health.find(h => h.id === "capture-exclusion")).toMatchObject({ status: "applied" });
  expect(result.health.find(h => h.id === "capture-exclusion")!.detail).toMatch(/does not prevent|not prevent/i);
  result.undo();
  expect(ports.window.setContentProtection).toHaveBeenLastCalledWith(false);
});
it("does not clear the clipboard when policy does not ask for it", async () => {
  const { ports } = setup();
  const result = await applySurfaceControls(policy({ clearOnEntry: false }), ports);
  expect(ports.clipboard.clear).not.toHaveBeenCalled();
  expect(result.health.find(h => h.id === "clipboard-clear")).toMatchObject({ status: "not-requested" });
});
it("blocks copy, cut and paste routes unless policy accommodates them, reporting without content", async () => {
  const blocked = setup();
  await applySurfaceControls(policy(), blocked.ports);
  expect(blocked.key("c", { control: true })).toBe(true);
  expect(blocked.key("Insert", { control: true })).toBe(true);
  expect(blocked.key("x", { control: true })).toBe(true);
  expect(blocked.key("v", { control: true })).toBe(true);
  expect(blocked.key("Insert", { shift: true })).toBe(true);
  expect(blocked.ports.report).toHaveBeenCalledWith("clipboard-paste");
  const copyOnly = setup();
  await applySurfaceControls(policy({ allowCopy: true }), copyOnly.ports);
  expect(copyOnly.key("c", { control: true })).toBe(false);
  expect(copyOnly.key("x", { control: true })).toBe(false);
  expect(copyOnly.key("v", { control: true })).toBe(true);
  const pasteOnly = setup();
  await applySurfaceControls(policy({ allowPaste: true }), pasteOnly.ports);
  expect(pasteOnly.key("v", { control: true })).toBe(false);
  expect(pasteOnly.key("c", { control: true })).toBe(true);
});
it.each([
  ["F12", {}, "developer-tools"], ["i", { control: true, shift: true }, "developer-tools"], ["j", { control: true, shift: true }, "developer-tools"],
  ["u", { control: true }, "view-source"], ["p", { control: true }, "print"], ["s", { control: true }, "print"], ["F5", {}, "reload"], ["r", { control: true }, "reload"],
])("blocks %s %j as %s", async (k, mods, kind) => {
  const t = setup(); await applySurfaceControls(policy({ allowCopy: true, allowPaste: true }), t.ports);
  expect(t.key(k, mods)).toBe(true);
  expect(t.ports.report).toHaveBeenCalledWith(kind);
});
it("leaves keyboard and screen-reader navigation keys alone", async () => {
  const t = setup(); await applySurfaceControls(policy(), t.ports);
  for (const k of ["Tab", "Escape", "Enter", "ArrowDown", "Insert", "F6", "F10"]) expect(t.key(k)).toBe(false);
  expect(t.key("Tab", { shift: true })).toBe(false);
  expect(t.key("f", { control: true })).toBe(false);
  expect(t.ports.report).not.toHaveBeenCalled();
});
it("suppresses context menus, closes opened developer tools and hides content from print", async () => {
  const t = setup(); const result = await applySurfaceControls(policy(), t.ports);
  const menu = { preventDefault: vi.fn() };
  t.contents.emit("context-menu", menu, {});
  expect(menu.preventDefault).toHaveBeenCalled();
  t.contents.emit("devtools-opened");
  expect(t.contents.closeDevTools).toHaveBeenCalled();
  expect(t.contents.insertCSS).toHaveBeenCalledWith(expect.stringContaining("@media print"));
  result.undo();
  await Promise.resolve();
  expect(t.contents.removeInsertedCSS).toHaveBeenCalledWith("css-key");
  const after = { preventDefault: vi.fn() };
  t.contents.emit("before-input-event", after, { type: "keyDown", key: "F12", control: false, shift: false, alt: false, meta: false });
  expect(after.preventDefault).not.toHaveBeenCalled();
});
it("fails browser-surface health when a packaged build carries remote debugging switches", async () => {
  const t = setup({ debugSwitches: () => ["remote-debugging-port"] });
  const result = await applySurfaceControls(policy(), t.ports);
  expect(result.health.find(h => h.id === "browser-surfaces")).toMatchObject({ status: "failed", required: true });
});
it("marks failed required controls and keeps optional failures reportable, and undo never throws", async () => {
  const t = setup({ window: { setContentProtection: vi.fn(() => { throw new Error("unsupported"); }), isDestroyed: () => false } });
  const optional = await applySurfaceControls(policy(), t.ports);
  expect(optional.health.find(h => h.id === "capture-exclusion")).toMatchObject({ status: "failed", required: false });
  const required = await applySurfaceControls(policy({}, ["capture-exclusion"]), setup({ window: t.ports.window }).ports);
  expect(required.health.find(h => h.id === "capture-exclusion")).toMatchObject({ status: "failed", required: true });
  expect(() => required.undo()).not.toThrow();
});
it("reports clipboard clearing failure with the policy's required flag", async () => {
  const t = setup({ clipboard: { clear: () => { throw new Error("busy"); } } });
  const result = await applySurfaceControls(policy({}, ["clipboard-clear"]), t.ports);
  expect(result.health.find(h => h.id === "clipboard-clear")).toMatchObject({ status: "failed", required: true });
});

it("blocks an Alt+F4 that reaches the app, without touching other Alt navigation", async () => {
  const t = setup(); await applySurfaceControls(policy({ allowCopy: true, allowPaste: true }), t.ports);
  expect(t.key("F4", { alt: true })).toBe(true);
  expect(t.ports.report).toHaveBeenCalledWith("alt-f4");
  expect(t.key("F4")).toBe(false);
  expect(t.key("ArrowLeft", { alt: true })).toBe(false);
  expect(t.key("Tab")).toBe(false);
});
