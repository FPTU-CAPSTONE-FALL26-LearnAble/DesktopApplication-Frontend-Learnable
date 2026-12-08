import { afterEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { notifyRecordingListener, useProctoringRecording } from "./useProctoringRecording";
import { recordingCameraStatus, resetRecorders } from "../recording/registry";
import type { ProctoringRecorder } from "../recording/recorder";

const attempt = { attemptId: "attempt", examScheduleId: "schedule" };
function fakeOpen() {
  const recorder: ProctoringRecorder = {
    phase: () => "recording", cameraStatus: () => "Recording", finish: vi.fn(async () => {}), drained: async () => {}, abort: vi.fn(),
  };
  return { recorder, open: vi.fn(() => recorder) };
}
afterEach(() => { resetRecorders(); vi.useRealTimers(); });

it("opens one recorder for the attempt, even through a StrictMode remount, and feeds Live Monitoring its camera", async () => {
  vi.useFakeTimers();
  const { recorder, open } = fakeOpen();
  renderHook(() => useProctoringRecording(attempt, "candidate", "cam-1", true, open), { wrapper: StrictMode });
  await act(async () => { vi.runAllTimers(); });
  expect(open).toHaveBeenCalledTimes(1);
  expect(open).toHaveBeenCalledWith({ attemptId: "attempt", examScheduleId: "schedule", candidateId: "candidate", cameraDeviceId: "cam-1" });
  expect(recorder.finish).not.toHaveBeenCalled();
  expect(recordingCameraStatus("attempt")).toBe("Recording");
  expect(recordingCameraStatus("other")).toBe("Unknown");
});

it("finishes at once when answering ends, and soon after the screen goes", async () => {
  vi.useFakeTimers();
  const { recorder, open } = fakeOpen();
  const { rerender } = renderHook(({ active }) => useProctoringRecording(attempt, "candidate", null, active, open), { initialProps: { active: true } });
  rerender({ active: false });
  expect(recorder.finish).toHaveBeenCalled();

  resetRecorders();
  const second = fakeOpen();
  const { unmount } = renderHook(() => useProctoringRecording(attempt, "candidate", null, true, second.open));
  unmount();
  expect(second.recorder.finish).not.toHaveBeenCalled();
  await act(async () => { vi.runAllTimers(); });
  expect(second.recorder.finish).toHaveBeenCalled();
});

it("tells the attempt's screen what the recorder says while the screen is there", () => {
  const { open } = fakeOpen();
  const onNotice = vi.fn();
  const { unmount } = renderHook(() => useProctoringRecording(attempt, "candidate", null, true, open, onNotice));
  notifyRecordingListener("attempt", "unavailable");
  notifyRecordingListener("other", "denied");
  expect(onNotice.mock.calls).toEqual([["unavailable"]]);
  unmount();
  notifyRecordingListener("attempt", "resumed");
  expect(onNotice).toHaveBeenCalledTimes(1);
});
