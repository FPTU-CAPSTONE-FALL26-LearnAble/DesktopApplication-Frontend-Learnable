import { afterEach, expect, it, vi } from "vitest";
import { createTestDayController } from "./controller";
import { reduce } from "./testDayMachine";
import { initialState, type MachineState, type TestDayPorts } from "./types";
import { attempt, devicesOk, entry, schedule } from "./fixtures";
import { ApiFailure } from "@/api/client";
import { StartRefused } from "@shared/domain/start-refusal";
import type { ActivityPolicy } from "@shared/domain/activity";

const ID = "sch-1";
const policy = (over: Partial<ActivityPolicy> = {}): ActivityPolicy => ({
  enabled: true, policyVersion: "activity-policy-v1", retentionDays: 30, consentAccepted: false, uploadGraceSeconds: 600,
  maxBatchSize: 100, maxMetadataBytes: 2048, flushIntervalSeconds: 5, flushJitterSeconds: 5, eventTypes: ["QUESTION_OPENED"], ...over,
});
const ready = entry(ID, { state: "ReadyToStart", canEnterWaitingRoom: true, canStartExam: true, scheduleStatus: "Open", attendanceStatus: "Present", openedAt: "2026-10-25T08:00:00.000Z", messageCode: "EXAM_READY_TO_START" });
const waiting = entry(ID, { state: "WaitingForOpen", canEnterWaitingRoom: true, scheduleStatus: "Published", attendanceStatus: "Present", messageCode: "EXAM_WAITING" });
const admitted = attempt;

afterEach(() => { vi.useRealTimers(); });

function setup(options: { status?: typeof ready; read?: TestDayPorts["api"]["getActivityPolicy"] | null; accept?: TestDayPorts["api"]["acceptActivityConsent"] } = {}) {
  vi.useFakeTimers();
  let state: MachineState = initialState;
  const getActivityPolicy = options.read === null ? undefined : options.read ?? vi.fn(async () => policy());
  const acceptActivityConsent = options.accept ?? vi.fn(async () => ({}));
  const protectedAdmission = vi.fn(async () => admitted);
  const ports: TestDayPorts = {
    protectedAdmission,
    api: { listTodaySchedules: async () => [schedule(ID)], getScheduleStatus: async () => options.status ?? ready, getActivityPolicy, acceptActivityConsent },
  };
  const controller = createTestDayController({ ports, getState: () => state, dispatch: e => { state = reduce(state, e); } });
  const reach = async () => { await controller.signedIn(); await controller.confirmExam(ID); await controller.devicesDone(devicesOk); await vi.advanceTimersByTimeAsync(0); };
  return { controller, ports, protectedAdmission, getActivityPolicy, acceptActivityConsent, reach, state: () => state };
}

it("asks for consent after the device check and admits only once the policy is accepted", async () => {
  const t = setup();
  await t.reach();
  expect(t.state().step).toBe("consent");
  expect(t.state().context.activity).toEqual({ status: "required", policy: policy() });
  expect(t.protectedAdmission).not.toHaveBeenCalled();

  await t.controller.acceptActivityConsent();
  expect(t.acceptActivityConsent).toHaveBeenCalledWith(ID, "activity-policy-v1", expect.any(AbortSignal));
  expect(t.protectedAdmission).toHaveBeenCalledOnce();
  expect(t.state().step).toBe("inExam");
  t.controller.dispose();
});

it.each([
  ["logging is off", policy({ enabled: false })],
  ["this version was already accepted", policy({ consentAccepted: true })],
])("passes straight through when %s", async (_, read) => {
  const t = setup({ read: vi.fn(async () => read) });
  await t.reach();
  expect(t.state().step).toBe("inExam");
  expect(t.acceptActivityConsent).not.toHaveBeenCalled();
  t.controller.dispose();
});

it("treats an exam service without activity logging as nothing to accept", async () => {
  const t = setup({ read: null });
  await t.reach();
  expect(t.state().step).toBe("inExam");
  t.controller.dispose();
});

it("asks while waiting for the exam to open, then waits", async () => {
  const t = setup({ status: waiting });
  await t.reach();
  expect(t.state().step).toBe("consent");
  await t.controller.acceptActivityConsent();
  expect(t.state().step).toBe("waitOpen");
  expect(t.protectedAdmission).not.toHaveBeenCalled();
  t.controller.dispose();
});

it("keeps a failed read recoverable and retries it", async () => {
  const read = vi.fn<NonNullable<TestDayPorts["api"]["getActivityPolicy"]>>()
    .mockRejectedValueOnce(new ApiFailure({ kind: "network" }))
    .mockResolvedValue(policy());
  const t = setup({ read });
  await t.reach();
  expect(t.state().context.activity).toMatchObject({ status: "failed", during: "load" });
  await t.controller.retryActivityPolicy();
  expect(t.state().context.activity.status).toBe("required");
  t.controller.dispose();
});

it("keeps the refusal code of a failed acceptance and never admits", async () => {
  const accept = vi.fn(async () => { throw new ApiFailure({ kind: "conflict", status: 409, code: "ACTIVITY_NOT_ALLOWED" }); });
  const t = setup({ accept });
  await t.reach();
  await t.controller.acceptActivityConsent();
  expect(t.state().step).toBe("consent");
  expect(t.state().context.activity).toMatchObject({ status: "failed", during: "accept", code: "ACTIVITY_NOT_ALLOWED" });
  expect(t.protectedAdmission).not.toHaveBeenCalled();
  t.controller.dispose();
});

it("returns to consent with a fresh policy read when the exam service refuses start for missing consent", async () => {
  const read = vi.fn<NonNullable<TestDayPorts["api"]["getActivityPolicy"]>>()
    .mockResolvedValueOnce(policy({ consentAccepted: true }))
    .mockResolvedValue(policy({ policyVersion: "activity-policy-v2" }));
  const t = setup({ read });
  t.protectedAdmission.mockRejectedValueOnce(new StartRefused("ACTIVITY_CONSENT_REQUIRED"));
  await t.reach();
  expect(t.state().step).toBe("consent");
  expect(read).toHaveBeenCalledTimes(2);
  expect(t.state().context.activity).toMatchObject({ status: "required", policy: { policyVersion: "activity-policy-v2" } });
  await t.controller.acceptActivityConsent();
  expect(t.acceptActivityConsent).toHaveBeenCalledWith(ID, "activity-policy-v2", expect.any(AbortSignal));
  expect(t.state().step).toBe("inExam");
  t.controller.dispose();
});

it("forgets consent when the student chooses another exam", () => {
  let state: MachineState = { step: "consent", context: { ...initialState.context, enrollment: schedule(ID), availableIds: [ID, "sch-2"], entryStatus: ready,
    deviceResult: devicesOk, activity: { status: "satisfied" } } };
  state = reduce({ ...state, step: "waitCheckIn" }, { type: "CHOOSE_ANOTHER" });
  expect(state.context.activity).toEqual({ status: "unchecked" });
});

it("ignores consent events outside the consent screen", () => {
  const state: MachineState = { step: "devices", context: { ...initialState.context, enrollment: schedule(ID), entryStatus: ready } };
  expect(reduce(state, { type: "ACTIVITY_CONSENT_ACCEPTED" })).toBe(state);
});

it("tells a pending exam-rules review apart from a connection failure", async () => {
  const { EntryReviewRequired } = await import("./errors");
  const review = setup({ read: null });
  review.protectedAdmission.mockRejectedValueOnce(new EntryReviewRequired());
  await review.reach();
  expect(review.state()).toMatchObject({ step: "startError", context: { error: "review" } });
  review.controller.dispose();

  const offline = setup({ read: null });
  offline.protectedAdmission.mockRejectedValueOnce(new TypeError("fetch failed"));
  await offline.reach();
  expect(offline.state()).toMatchObject({ step: "startError", context: { error: "start" } });
  offline.controller.dispose();
});

it("keeps the reason entry stopped when the next status poll arrives", async () => {
  const { EntryReviewRequired } = await import("./errors");
  const t = setup({ read: null });
  t.protectedAdmission.mockRejectedValueOnce(new EntryReviewRequired());
  await t.reach();
  expect(t.state().context.error).toBe("review");
  await vi.advanceTimersByTimeAsync(5000);
  expect(t.state()).toMatchObject({ step: "startError", context: { error: "review" } });
  t.controller.dispose();
});
