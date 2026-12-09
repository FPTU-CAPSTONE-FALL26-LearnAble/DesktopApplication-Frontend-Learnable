import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import type { LockdownState } from "@shared/contracts/lockdown";
import type { ActivityRecorder } from "../activity/recorder";
import { useActivityLog } from "./useActivityLog";

const attempt = { attemptId: "attempt-1", examScheduleId: "schedule-1" };

function setup() {
  let publish: (state: LockdownState) => void = () => {};
  const unsubscribe = vi.fn();
  vi.stubGlobal("learnable", {
    lockdown: {
      onActivity: () => () => {},
      onState: (listener: typeof publish) => { publish = listener; return unsubscribe; },
    },
  });
  const recorder = { record: vi.fn(), end: vi.fn(), flush: vi.fn(async () => {}), close: vi.fn() };
  const open = vi.fn(() => recorder as unknown as ActivityRecorder);
  const view = renderHook(() => useActivityLog(attempt, "candidate-1", open));
  const state = (phase: string, reason: string | null) => publish({ phase, reason } as unknown as LockdownState);
  return { recorder, state, unsubscribe, view };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("useActivityLog", () => {
  it("ends the session as AppClosed and uploads it when the student leaves by emergency exit", () => {
    const { recorder, state } = setup();
    state("Releasing", "emergency-exit");
    expect(recorder.end).toHaveBeenCalledWith("AppClosed");
    expect(recorder.flush).toHaveBeenCalled();
  });

  it("leaves the session open for other lockdown changes", () => {
    const { recorder, state } = setup();
    state("Active", null);
    state("Suspended", "service-disconnected");
    state("Released", "verified-submission");
    expect(recorder.end).not.toHaveBeenCalled();
  });

  it("stops listening once the attempt leaves the screen", () => {
    const { recorder, unsubscribe, view } = setup();
    view.unmount();
    expect(unsubscribe).toHaveBeenCalled();
    expect(recorder.close).toHaveBeenCalled();
  });
});
