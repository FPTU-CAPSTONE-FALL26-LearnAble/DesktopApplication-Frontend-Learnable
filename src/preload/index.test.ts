// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { IPC, type LearnableApi } from "@shared/contracts/desktop-api";
import { DEMO_IPC } from "@shared/contracts/demo-recovery";
import { PREFLIGHT_IPC } from "@shared/contracts/preflight";
import { RESOURCE_IPC } from "@shared/contracts/resources";
import { EXAM_AUDIO_IPC } from "@shared/contracts/exam-audio";
import { LOCKDOWN_IPC, type LockdownState } from "@shared/contracts/lockdown";

const bridge = vi.hoisted(() => ({ exposeInMainWorld: vi.fn(), send: vi.fn(), invoke: vi.fn(), on: vi.fn(), removeListener: vi.fn() }));
vi.mock("electron", () => ({ contextBridge: { exposeInMainWorld: bridge.exposeInMainWorld }, ipcRenderer: bridge }));

describe("preload bridge", () => {
  it("exposes named methods with the shared channels and no raw IPC", async () => {
    await import("./index");
    expect(bridge.exposeInMainWorld).toHaveBeenCalledOnce();
    const [name, api] = bridge.exposeInMainWorld.mock.calls[0] as [string, LearnableApi];
    expect(name).toBe("learnable");
    expect(Object.keys(api).sort()).toEqual(["clearToken", "demo", "examAudio", "examStarted", "lockdown", "preflight", "readToken", "renewToken", "reportCameraState", "resources", "writeToken"]);
    api.examStarted(); api.reportCameraState("off");
    expect(bridge.send.mock.calls).toEqual([[IPC.examStarted], [IPC.cameraState, "off"]]);
    expect(api).not.toHaveProperty("ipcRenderer");
    bridge.invoke.mockResolvedValueOnce("stored");
    await expect(api.readToken()).resolves.toBe("stored");
    const pair = { accessToken: "access", refreshToken: "refresh", accessTokenExpiresAt: "2031-03-09T08:15:00Z" };
    await api.writeToken(pair);
    await api.renewToken("stored");
    await api.clearToken();
    expect(bridge.invoke.mock.calls).toEqual([[IPC.tokenRead], [IPC.tokenWrite, pair], [IPC.tokenRefused, "stored"], [IPC.tokenClear]]);
    await api.demo.start(); await api.demo.getState(); await api.demo.emergencyExit("owned-session");
    expect(bridge.invoke.mock.calls.slice(-3)).toEqual([[DEMO_IPC.start], [DEMO_IPC.state], [DEMO_IPC.exit, "owned-session"]]);
    const scope = { scheduleId: "11111111-1111-4111-8111-111111111111" };
    await api.preflight.prepareSchedule(scope);
    await api.preflight.requestEntry("preflight-1");
    expect(bridge.invoke.mock.calls.slice(-2)).toEqual([[PREFLIGHT_IPC.prepareSchedule, scope], [PREFLIGHT_IPC.entry, "preflight-1"]]);
    const clip = { attemptId: "11111111-1111-4111-8111-111111111111", questionId: "22222222-2222-4222-8222-222222222222" };
    await api.examAudio.get(clip); await api.examAudio.screenReaderActive();
    expect(bridge.invoke.mock.calls.slice(-2)).toEqual([[EXAM_AUDIO_IPC.get, clip], [EXAM_AUDIO_IPC.screenReader]]);
    const confirm = { requestId: "request", lockdownId: "lockdown" };
    await api.lockdown.confirmSubmission(confirm);
    expect(bridge.invoke).toHaveBeenLastCalledWith(LOCKDOWN_IPC.confirmSubmission, confirm);
    expect(api).not.toHaveProperty("examSubmitted");
    const listener = vi.fn();
    const off = api.lockdown.onState(listener);
    const secondOff = api.lockdown.onState(vi.fn());
    const blockedListener = vi.fn();
    const offBlocked = api.resources.onBlocked(blockedListener);
    const blocked = { id: 1, kind: "popup", label: "https://example.com/" };
    bridge.on.mock.calls.find(call => call[0] === RESOURCE_IPC.blocked)![1]({ privilegedEvent: true }, blocked);
    expect(blockedListener).toHaveBeenCalledWith(blocked);
    await api.resources.open({ requestId: "r", lockdownId: "l", url: "https://example.com/" });
    expect(bridge.invoke).toHaveBeenLastCalledWith(RESOURCE_IPC.open, { requestId: "r", lockdownId: "l", url: "https://example.com/" });
    offBlocked();
    expect(bridge.send).toHaveBeenLastCalledWith(RESOURCE_IPC.unsubscribe);
    bridge.removeListener.mockClear();
    expect(bridge.on.mock.calls.filter(call => call[0] === LOCKDOWN_IPC.changed)).toHaveLength(1);
    const state = { phase: "Suspended" } as LockdownState;
    bridge.on.mock.calls[0][1]({ privilegedEvent: true }, state);
    expect(listener).toHaveBeenCalledWith(state);
    off(); expect(bridge.removeListener).not.toHaveBeenCalled();
    secondOff(); expect(bridge.removeListener).toHaveBeenCalledWith(LOCKDOWN_IPC.changed, expect.any(Function));
  });
});

it("delivers activity signals to subscribers and unsubscribes after the last one leaves", async () => {
  await import("./index");
  const [, api] = bridge.exposeInMainWorld.mock.calls[0] as [string, LearnableApi];
  bridge.send.mockClear(); bridge.on.mockClear(); bridge.removeListener.mockClear();
  const listener = vi.fn();
  const off = api.lockdown.onActivity!(listener);
  expect(bridge.send).toHaveBeenLastCalledWith(LOCKDOWN_IPC.activitySubscribe);
  const signal = { type: "EXAM_WINDOW_FOCUS_LOST", metadata: {} };
  bridge.on.mock.calls.find(call => call[0] === LOCKDOWN_IPC.activity)![1]({}, signal);
  expect(listener).toHaveBeenCalledWith(signal);
  off();
  expect(bridge.send).toHaveBeenLastCalledWith(LOCKDOWN_IPC.activityUnsubscribe);
  expect(bridge.removeListener).toHaveBeenCalledWith(LOCKDOWN_IPC.activity, expect.any(Function));
});
