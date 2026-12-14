import { afterEach, expect, it, vi } from "vitest";
import { createTestDayController } from "./controller";
import { reduce } from "./testDayMachine";
import { initialState, type MachineState, type TestDayPorts } from "./types";
import { attempt, devicesOk, entry, schedule } from "./fixtures";
import { ApiFailure } from "@/api/client";
import { StartRefused } from "@shared/domain/start-refusal";
import type { ActivityPolicy } from "@shared/domain/activity";
import type { RecordingPolicy } from "@shared/domain/recording";

const ID = "sch-1";
const recordingPolicy = (over: Partial<RecordingPolicy> = {}): RecordingPolicy => ({
  enabled: true, recordingRequired: true, cameraUnavailablePolicy: "AllowWithFlag", policyVersion: "recording-policy-v1",
  retentionDays: 30, consentAccepted: false, uploadGraceSeconds: 600, segmentDurationSeconds: 60, uploadJitterMaxSeconds: 10,
  maxSegmentSizeBytes: 52_428_800, ...over,
});
const activityPolicy: ActivityPolicy = {
  enabled: true, policyVersion: "activity-policy-v1", retentionDays: 30, consentAccepted: false, uploadGraceSeconds: 600,
  maxBatchSize: 100, maxMetadataBytes: 2048, flushIntervalSeconds: 5, flushJitterSeconds: 5, eventTypes: [],
};
const ready = entry(ID, { state: "ReadyToStart", canEnterWaitingRoom: true, canStartExam: true, scheduleStatus: "Open", attendanceStatus: "Present", openedAt: "2026-10-25T08:00:00.000Z", messageCode: "EXAM_READY_TO_START" });
const waiting = entry(ID, { state: "WaitingForOpen", canEnterWaitingRoom: true, scheduleStatus: "Published", attendanceStatus: "Present", messageCode: "EXAM_WAITING" });
const refusal = (code: string) => new ApiFailure({ kind: "conflict", status: 409, code });

afterEach(() => { vi.useRealTimers(); });

type Api = TestDayPorts["api"];
function setup(options: {
  status?: typeof ready;
  activity?: Api["getActivityPolicy"] | null;
  read?: Api["getRecordingPolicy"] | null;
  accept?: Api["acceptRecordingConsent"];
} = {}) {
  vi.useFakeTimers();
  let state: MachineState = initialState;
  const getActivityPolicy = options.activity === null ? undefined : options.activity ?? vi.fn(async () => ({ ...activityPolicy, consentAccepted: true }));
  const acceptActivityConsent = vi.fn(async () => ({}));
  const getRecordingPolicy = options.read === null ? undefined : options.read ?? vi.fn(async () => recordingPolicy());
  const acceptRecordingConsent = options.accept ?? vi.fn(async () => ({}));
  const protectedAdmission = vi.fn(async () => attempt);
  const ports: TestDayPorts = {
    protectedAdmission,
    api: { listTodaySchedules: async () => [schedule(ID)], getScheduleStatus: async () => options.status ?? ready,
      getActivityPolicy, acceptActivityConsent, getRecordingPolicy, acceptRecordingConsent },
  };
  const controller = createTestDayController({ ports, getState: () => state, dispatch: e => { state = reduce(state, e); } });
  const reach = async () => { await controller.signedIn(); await controller.confirmExam(ID); await controller.devicesDone(devicesOk); await vi.advanceTimersByTimeAsync(0); };
  return { controller, protectedAdmission, getRecordingPolicy, acceptRecordingConsent, acceptActivityConsent, reach, state: () => state };
}

it("asks for recording consent after the device check and admits only once it is accepted", async () => {
  const t = setup();
  await t.reach();
  expect(t.state().step).toBe("consent");
  expect(t.state().context.recording).toEqual({ status: "required", policy: recordingPolicy() });
  expect(t.protectedAdmission).not.toHaveBeenCalled();

  await t.controller.acceptConsent();
  expect(t.acceptRecordingConsent).toHaveBeenCalledWith(ID, "recording-policy-v1", expect.any(AbortSignal));
  expect(t.protectedAdmission).toHaveBeenCalledOnce();
  expect(t.state().step).toBe("inExam");
  t.controller.dispose();
});

it("asks for both notices on one screen and saves both with one agreement, activity first", async () => {
  const t = setup({ activity: vi.fn(async () => activityPolicy) });
  const order: string[] = [];
  t.acceptActivityConsent.mockImplementation(async () => { order.push("activity"); return {}; });
  vi.mocked(t.acceptRecordingConsent).mockImplementation(async () => { order.push("recording"); return {}; });
  await t.reach();
  expect(t.state().step).toBe("consent");
  expect(t.state().context).toMatchObject({ activity: { status: "required" }, recording: { status: "required" } });

  await t.controller.acceptConsent();
  expect(order).toEqual(["activity", "recording"]);
  expect(t.state().step).toBe("inExam");
  t.controller.dispose();
});

it("stops at a failed activity save without saving the recording consent", async () => {
  const t = setup({ activity: vi.fn(async () => activityPolicy) });
  t.acceptActivityConsent.mockRejectedValueOnce(new ApiFailure({ kind: "network" }));
  await t.reach();
  await t.controller.acceptConsent();
  expect(t.state()).toMatchObject({ step: "consent", context: { activity: { status: "failed", during: "accept" }, recording: { status: "required" } } });
  expect(t.acceptRecordingConsent).not.toHaveBeenCalled();

  await t.controller.retryConsent();
  expect(t.state().context.activity.status).toBe("required");
  await t.controller.acceptConsent();
  expect(t.acceptRecordingConsent).toHaveBeenCalledOnce();
  expect(t.state().step).toBe("inExam");
  t.controller.dispose();
});

it("cannot be agreed to while a notice is still loading", async () => {
  let release!: (policy: RecordingPolicy) => void;
  const t = setup({ activity: vi.fn(async () => activityPolicy), read: vi.fn(() => new Promise<RecordingPolicy>((resolve) => { release = resolve; })) });
  await t.reach();
  expect(t.state().context).toMatchObject({ activity: { status: "required" }, recording: { status: "loading" } });
  await t.controller.acceptConsent();
  expect(t.acceptActivityConsent).not.toHaveBeenCalled();
  release(recordingPolicy());
  await vi.advanceTimersByTimeAsync(0);
  expect(t.state().context.recording.status).toBe("required");
  t.controller.dispose();
});

it.each([
  ["the attempt is not recorded", recordingPolicy({ recordingRequired: false })],
  ["proctoring is on but this exam needs no camera", recordingPolicy({ enabled: true, recordingRequired: false, policyVersion: "" })],
  ["this version was already accepted", recordingPolicy({ consentAccepted: true })],
])("passes straight through when %s", async (_, read) => {
  const t = setup({ read: vi.fn(async () => read) });
  await t.reach();
  expect(t.state().step).toBe("inExam");
  expect(t.acceptRecordingConsent).not.toHaveBeenCalled();
  t.controller.dispose();
});

it("treats an exam service without proctoring as nothing to accept", async () => {
  const t = setup({ read: null });
  await t.reach();
  expect(t.state().step).toBe("inExam");
  t.controller.dispose();
});

it("asks while waiting for the exam to open, then waits", async () => {
  const t = setup({ status: waiting });
  await t.reach();
  expect(t.state().step).toBe("consent");
  await t.controller.acceptConsent();
  expect(t.state().step).toBe("waitOpen");
  expect(t.protectedAdmission).not.toHaveBeenCalled();
  t.controller.dispose();
});

it("keeps a failed read recoverable and retries it", async () => {
  const read = vi.fn<NonNullable<Api["getRecordingPolicy"]>>()
    .mockRejectedValueOnce(new ApiFailure({ kind: "network" }))
    .mockResolvedValue(recordingPolicy());
  const t = setup({ read });
  await t.reach();
  expect(t.state().context.recording).toMatchObject({ status: "failed", during: "load" });
  await t.controller.retryConsent();
  expect(t.state().context.recording.status).toBe("required");
  t.controller.dispose();
});

it("keeps a network failure on acceptance retryable and never admits", async () => {
  const t = setup({ accept: vi.fn(async () => { throw new ApiFailure({ kind: "network" }); }) });
  await t.reach();
  await t.controller.acceptConsent();
  expect(t.state()).toMatchObject({ step: "consent", context: { recording: { status: "failed", during: "accept" } } });
  expect(t.state().context.recording).not.toHaveProperty("code", expect.any(String));
  expect(t.protectedAdmission).not.toHaveBeenCalled();
  t.controller.dispose();
});

it.each(["RECORDING_FORBIDDEN", "RECORDING_NOT_FOUND", "CONSENT_LOCKED", "RECORDING_NOT_ALLOWED"])(
  "keeps %s as a blocking refusal and never admits", async (code) => {
    const t = setup({ accept: vi.fn(async () => { throw refusal(code); }) });
    await t.reach();
    await t.controller.acceptConsent();
    expect(t.state().step).toBe("consent");
    expect(t.state().context.recording).toMatchObject({ status: "failed", during: "accept", code });
    expect(t.protectedAdmission).not.toHaveBeenCalled();
    t.controller.dispose();
  });

it("shows the new notice again when the policy version changed", async () => {
  const read = vi.fn<NonNullable<Api["getRecordingPolicy"]>>()
    .mockResolvedValueOnce(recordingPolicy())
    .mockResolvedValue(recordingPolicy({ policyVersion: "recording-policy-v2" }));
  const accept = vi.fn<NonNullable<Api["acceptRecordingConsent"]>>()
    .mockRejectedValueOnce(refusal("INVALID_RECORDING_CONSENT"))
    .mockResolvedValue({});
  const t = setup({ read, accept });
  await t.reach();
  await t.controller.acceptConsent();
  await vi.advanceTimersByTimeAsync(0);
  expect(read).toHaveBeenCalledTimes(2);
  expect(t.state().context.recording).toMatchObject({ status: "required", changed: true, policy: { policyVersion: "recording-policy-v2" } });
  expect(t.protectedAdmission).not.toHaveBeenCalled();

  await t.controller.acceptConsent();
  expect(accept).toHaveBeenLastCalledWith(ID, "recording-policy-v2", expect.any(AbortSignal));
  expect(t.state().step).toBe("inExam");
  t.controller.dispose();
});

it("continues when recording was switched off while the student read the notice", async () => {
  const read = vi.fn<NonNullable<Api["getRecordingPolicy"]>>()
    .mockResolvedValueOnce(recordingPolicy())
    .mockResolvedValue(recordingPolicy({ enabled: false, recordingRequired: false }));
  const t = setup({ read, accept: vi.fn(async () => { throw refusal("RECORDING_DISABLED"); }) });
  await t.reach();
  await t.controller.acceptConsent();
  await vi.advanceTimersByTimeAsync(0);
  expect(read).toHaveBeenCalledTimes(2);
  expect(t.state().step).toBe("inExam");
  t.controller.dispose();
});

it("returns to recording consent with a fresh read when the start is refused for missing consent", async () => {
  const read = vi.fn<NonNullable<Api["getRecordingPolicy"]>>()
    .mockResolvedValueOnce(recordingPolicy({ consentAccepted: true }))
    .mockResolvedValue(recordingPolicy({ policyVersion: "recording-policy-v2" }));
  const t = setup({ read });
  t.protectedAdmission.mockRejectedValueOnce(new StartRefused("RECORDING_CONSENT_REQUIRED"));
  await t.reach();
  expect(t.state().step).toBe("consent");
  expect(read).toHaveBeenCalledTimes(2);
  expect(t.state().context.recording).toMatchObject({ status: "required", policy: { policyVersion: "recording-policy-v2" } });
  await t.controller.acceptConsent();
  expect(t.acceptRecordingConsent).toHaveBeenCalledWith(ID, "recording-policy-v2", expect.any(AbortSignal));
  expect(t.state().step).toBe("inExam");
  t.controller.dispose();
});

it("shows the refusal instead of looping when consent is on file yet the start is still refused", async () => {
  const t = setup({ read: vi.fn(async () => recordingPolicy({ consentAccepted: true })) });
  t.protectedAdmission.mockRejectedValue(new StartRefused("RECORDING_CONSENT_REQUIRED"));
  await t.reach();
  expect(t.state()).toMatchObject({ step: "startError", context: { error: "refused", startRefusal: "RECORDING_CONSENT_REQUIRED" } });
  expect(t.protectedAdmission).toHaveBeenCalledOnce();
  t.controller.dispose();
});

it("forgets recording consent when the student chooses another exam", () => {
  const state: MachineState = { step: "waitCheckIn", context: { ...initialState.context, enrollment: schedule(ID), availableIds: [ID, "sch-2"], entryStatus: ready,
    deviceResult: devicesOk, activity: { status: "satisfied" }, recording: { status: "satisfied" } } };
  expect(reduce(state, { type: "CHOOSE_ANOTHER" }).context.recording).toEqual({ status: "unchecked" });
});

it("ignores recording events outside the consent screen", () => {
  const state: MachineState = { step: "devices", context: { ...initialState.context, enrollment: schedule(ID), entryStatus: ready } };
  expect(reduce(state, { type: "RECORDING_CONSENT_ACCEPTED" })).toBe(state);
});
