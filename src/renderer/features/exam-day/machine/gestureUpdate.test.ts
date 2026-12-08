import { afterEach, describe, expect, it, vi } from "vitest";
import type { GestureConfiguration } from "@shared/contracts/gestureConfiguration";
import { createTestDayController } from "./controller";
import { reduce } from "./testDayMachine";
import { initialState, type MachineState, type TestDayPorts } from "./types";
import { gestureUpdateNeeded, installGestureConfiguration, installedGestureConfiguration, installedGestureSetup } from "../gestureSetup";

const configuration = (version: number, isEnabled = true): GestureConfiguration => ({
  version, isEnabled, confidenceThreshold: 0.7, holdDurationMs: 500, cooldownMs: 1000, requireRelease: true,
  bindings: [{ gestureCode: "OPEN_PALM", actionCode: "NEXT_ITEM", isEnabled: true }],
});

function setup(latest: GestureConfiguration | null, installed: GestureConfiguration | null) {
  let state: MachineState = initialState;
  let stored = installed;
  const listTodaySchedules = vi.fn(async () => []);
  const gestures = {
    latest: vi.fn(async (): Promise<GestureConfiguration | null> => latest),
    installed: () => stored,
    install: vi.fn((next: GestureConfiguration) => { stored = next; }),
  };
  const ports: TestDayPorts = { api: { listTodaySchedules }, gestures };
  const controller = createTestDayController({ ports, getState: () => state, dispatch: (event) => { state = reduce(state, event); } });
  return { controller, gestures, listTodaySchedules, state: () => state, stored: () => stored };
}

describe("gesture settings checked first after sign-in (UC-68)", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("installs another version by itself, then continues only when the student does", async () => {
    const t = setup(configuration(5, false), configuration(4));
    try {
      await t.controller.signedIn();
      expect(t.state().step).toBe("gestureUpdate");
      expect(t.stored()).toEqual(configuration(5, false));
      expect(t.state().context).toMatchObject({ gestureUpdate: configuration(5, false), gestureUpdatePhase: "installed" });
      // Nothing else happens until the student continues.
      expect(t.listTodaySchedules).not.toHaveBeenCalled();
      await t.controller.updateGestureSettings();
      expect(t.state().context.gestureUpdate).toBeNull();
      expect(t.listTodaySchedules).toHaveBeenCalledOnce();
      expect(t.state().step).toBe("noExam");
    } finally { t.controller.dispose(); }
  });

  it("installs on a computer that has no settings yet", async () => {
    const t = setup(configuration(1), null);
    try {
      await t.controller.signedIn();
      expect(t.state().step).toBe("gestureUpdate");
      expect(t.stored()).toEqual(configuration(1));
    } finally { t.controller.dispose(); }
  });

  it("goes straight on when the installed version is current", async () => {
    const t = setup(configuration(4), configuration(4));
    try {
      await t.controller.signedIn();
      expect(t.state().step).toBe("noExam");
      expect(t.gestures.install).not.toHaveBeenCalled();
    } finally { t.controller.dispose(); }
  });

  it("blocks when the settings cannot be read, retries by itself and installs once the read works", async () => {
    vi.useFakeTimers();
    const t = setup(null, configuration(4));
    try {
      await t.controller.signedIn();
      expect(t.state()).toMatchObject({ step: "gestureUpdate", context: { gestureUpdatePhase: "failed" } });
      // Continue does nothing with the old settings.
      await t.controller.updateGestureSettings();
      expect(t.listTodaySchedules).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(5000);
      expect(t.gestures.latest).toHaveBeenCalledTimes(2);
      expect(t.state().context.gestureUpdatePhase).toBe("failed");
      t.gestures.latest.mockResolvedValue(configuration(5));
      await vi.advanceTimersByTimeAsync(5000);
      expect(t.stored()).toEqual(configuration(5));
      expect(t.state().context.gestureUpdatePhase).toBe("installed");
    } finally { t.controller.dispose(); }
  });

  it("goes on after a retry finds this computer already current", async () => {
    const t = setup(null, configuration(4));
    try {
      await t.controller.signedIn();
      t.gestures.latest.mockResolvedValue(configuration(4));
      await t.controller.retryGestureUpdate();
      expect(t.state().step).toBe("noExam");
      expect(t.gestures.install).not.toHaveBeenCalled();
    } finally { t.controller.dispose(); }
  });

  it("marks the download failed when this computer cannot store the new settings", async () => {
    const t = setup(configuration(5), configuration(4));
    t.gestures.install.mockImplementation(() => { throw new Error("storage full"); });
    try {
      await t.controller.signedIn();
      expect(t.state().context.gestureUpdatePhase).toBe("failed");
    } finally { t.controller.dispose(); }
  });

  it("stops retrying after sign-out", async () => {
    vi.useFakeTimers();
    const t = setup(null, null);
    try {
      await t.controller.signedIn();
      t.controller.signOut();
      await vi.advanceTimersByTimeAsync(20000);
      expect(t.gestures.latest).toHaveBeenCalledOnce();
      expect(t.state().step).toBe("signIn");
    } finally { t.controller.dispose(); }
  });

  it("drops the check when the student signs out while it is read", async () => {
    let finish!: (value: GestureConfiguration) => void;
    const t = setup(null, null);
    t.gestures.latest.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    try {
      const signingIn = t.controller.signedIn();
      t.controller.signOut();
      finish(configuration(9));
      await signingIn;
      expect(t.state().step).toBe("signIn");
      expect(t.listTodaySchedules).not.toHaveBeenCalled();
    } finally { t.controller.dispose(); }
  });

  it("ignores Continue anywhere but the update step", async () => {
    const t = setup(configuration(4), configuration(4));
    try {
      await t.controller.signedIn();
      await t.controller.updateGestureSettings();
      expect(t.gestures.install).not.toHaveBeenCalled();
    } finally { t.controller.dispose(); }
  });
});

describe("installed gesture settings on this computer", () => {
  afterEach(() => { localStorage.clear(); });

  it("keeps the installed configuration and gives the device check its settings", () => {
    expect(installedGestureConfiguration()).toBeNull();
    expect(installedGestureSetup()).toMatchObject({ source: "defaults", version: null });
    installGestureConfiguration(configuration(6));
    expect(installedGestureConfiguration()).toEqual(configuration(6));
    expect(installedGestureSetup()).toMatchObject({ source: "configured", version: 6, settings: { minScore: 0.7, bindings: { OPEN_PALM: "next" } } });
  });

  it("treats a damaged stored copy as nothing installed", () => {
    localStorage.setItem("learnable.gestureConfiguration", "{not json");
    expect(installedGestureConfiguration()).toBeNull();
    localStorage.setItem("learnable.gestureConfiguration", JSON.stringify({ version: "x" }));
    expect(installedGestureConfiguration()).toBeNull();
  });

  it("needs an update only for a readable configuration with another version", () => {
    expect(gestureUpdateNeeded(configuration(2), configuration(2))).toBe(false);
    expect(gestureUpdateNeeded(configuration(3), configuration(2))).toBe(true);
    expect(gestureUpdateNeeded(configuration(3), null)).toBe(true);
    expect(gestureUpdateNeeded(null, null)).toBe(false);
  });
});
