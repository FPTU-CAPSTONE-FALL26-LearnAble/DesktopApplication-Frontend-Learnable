import { expect, it } from "vitest";
import { createActivitySignalMapper } from "./activity-signals";

it("maps focus, minimize and full-screen observations", () => {
  const map = createActivitySignalMapper("Windows");
  expect(map({ type: "focus-lost-observation" })).toEqual([{ type: "EXAM_WINDOW_FOCUS_LOST", metadata: {} }]);
  expect(map({ type: "focus-restored" })).toEqual([{ type: "EXAM_WINDOW_FOCUS_GAINED", metadata: {} }]);
  expect(map({ type: "window.minimize" }).map(s => s.type)).toEqual(["EXAM_WINDOW_MINIMIZED", "EXAM_WINDOW_RESTORED"]);
  expect(map({ type: "window.leave-full-screen" }).map(s => s.type)).toEqual(["FULLSCREEN_EXITED"]);
});

it("maps refused clipboard actions and shortcuts, and nothing else", () => {
  const map = createActivitySignalMapper("Windows");
  expect(map({ type: "surface.blocked", metadata: { kind: "clipboard-paste" } })).toEqual([{ type: "PASTE_ATTEMPTED", metadata: { outcome: "Blocked" } }]);
  expect(map({ type: "surface.blocked", metadata: { kind: "alt-tab" } })).toEqual([{ type: "KEY_SHORTCUT_USED", metadata: { shortcut: "ALT_TAB", outcome: "Blocked" } }]);
  expect(map({ type: "surface.blocked", metadata: { kind: "developer-tools" } })).toEqual([]);
  expect(map({ type: "navigation.blocked", metadata: { kind: "popup", label: "https://example.com/x" } })).toEqual([]);
  expect(map({ type: "control.status" })).toEqual([]);
});

it("reports policy-listed applications when they appear and when they go", () => {
  const map = createActivitySignalMapper("Windows");
  expect(map({ type: "process.changed", metadata: { verdict: "forbidden", count: "2", applications: "discord.exe,obs64.exe" } })).toEqual([
    { type: "MONITORED_APP_STARTED", metadata: { processName: "discord.exe", platform: "Windows" } },
    { type: "MONITORED_APP_STARTED", metadata: { processName: "obs64.exe", platform: "Windows" } },
  ]);
  // An uncertain inspection says nothing about which applications run.
  expect(map({ type: "process.changed", metadata: { verdict: "uncertain", count: "0" } })).toEqual([]);
  expect(map({ type: "process.changed", metadata: { verdict: "compliant", count: "0" } })).toEqual([
    { type: "MONITORED_APP_STOPPED", metadata: { processName: "discord.exe", platform: "Windows" } },
    { type: "MONITORED_APP_STOPPED", metadata: { processName: "obs64.exe", platform: "Windows" } },
  ]);
});

it("leaves out application names the exam service would refuse", () => {
  const map = createActivitySignalMapper("Windows");
  expect(map({ type: "process.changed", metadata: { verdict: "forbidden", applications: "C:\\tools\\x.exe" } })).toEqual([]);
});

it("reports one disconnect per outage and the reconnect that ends it", () => {
  const map = createActivitySignalMapper("Windows");
  expect(map({ type: "connectivity.restored" })).toEqual([]);
  expect(map({ type: "connectivity.interrupted" })).toEqual([{ type: "NETWORK_DISCONNECTED", metadata: { reasonCode: "ConnectionLost" } }]);
  expect(map({ type: "connectivity.lost" })).toEqual([]);
  expect(map({ type: "connectivity.restored" })).toEqual([{ type: "NETWORK_RECONNECTED", metadata: {} }]);
  expect(map({ type: "connectivity.lost" })).toEqual([{ type: "NETWORK_DISCONNECTED", metadata: { reasonCode: "Timeout" } }]);
});
