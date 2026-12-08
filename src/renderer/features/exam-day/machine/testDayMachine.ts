/**
 * Test-day — reducer THUẦN (Test-Day Screen-Flow Spec v2 §1, §4, §5).
 *
 * Không gọi mạng, không nói, không hẹn giờ: controller lo tác dụng phụ. Bất biến:
 * - không nhảy bước (BR-11): chỉ chuyển theo bảng dưới, sự kiện sai bước bị bỏ;
 * - admission only after the authoritative entry status permits it and devices were checked IN THIS RUN;
 * - vào lại sau crash TRƯỚC khi bắt đầu: kiểm thiết bị chạy lại; SAU khi bắt đầu (InProgress) dùng lại kết quả đã kiểm
 *   trên máy này và vào thẳng bài thi (spec §5, UC-18).
 */
import { isHeldEntry, permitsAdmission, permitsWaiting, type EntryStatus } from "@shared/domain/entry-status";
import { examChoiceId } from "@shared/domain/enrollment";
import { startRefusalOutcome } from "@shared/domain/start-refusal";
import { activityConsentSatisfied } from "@shared/domain/activity";
import { recordingConsentSatisfied } from "@shared/domain/recording";
import {
  initialState,
  type ConsentState,
  type Context,
  type Event,
  type MachineState,
  type Step,
} from "./types";

function at(step: Step, context: Context): MachineState {
  return { step, context };
}

/** After the device check: one consent screen while the activity or the recording notice still needs accepting. */
function afterDevices(context: Context, next: "waitOpen" | "ready"): Step {
  if (!context.deviceResult) return "devices";
  return context.activity.status === "satisfied" && context.recording.status === "satisfied" ? next : "consent";
}

const unchecked = { status: "unchecked" } as const;

interface ConsentKind {
  key: "activity" | "recording";
  events: {
    requested: Event["type"]; loaded: Event["type"]; failed: Event["type"];
    accept: Event["type"]; accepted: Event["type"]; refused: Event["type"];
  };
  satisfied: (policy: never) => boolean;
  /** Refusal codes after which the policy is read again rather than reported. */
  reread: readonly string[];
  /** The start refusal that sends the student back for this notice. Null: a satisfied re-read simply continues. */
  loopGuard: string | null;
}

const ACTIVITY: ConsentKind = {
  key: "activity",
  events: { requested: "ACTIVITY_POLICY_REQUESTED", loaded: "ACTIVITY_POLICY_LOADED", failed: "ACTIVITY_POLICY_FAILED",
    accept: "ACTIVITY_CONSENT_REQUESTED", accepted: "ACTIVITY_CONSENT_ACCEPTED", refused: "ACTIVITY_CONSENT_FAILED" },
  satisfied: activityConsentSatisfied as (policy: never) => boolean,
  reread: [],
  loopGuard: null,
};

const RECORDING: ConsentKind = {
  key: "recording",
  events: { requested: "RECORDING_POLICY_REQUESTED", loaded: "RECORDING_POLICY_LOADED", failed: "RECORDING_POLICY_FAILED",
    accept: "RECORDING_CONSENT_REQUESTED", accepted: "RECORDING_CONSENT_ACCEPTED", refused: "RECORDING_CONSENT_FAILED" },
  satisfied: recordingConsentSatisfied as (policy: never) => boolean,
  // The version changed (the text may differ, so it is shown again) or recording was switched off (the read says so).
  reread: ["INVALID_RECORDING_CONSENT", "RECORDING_DISABLED"],
  loopGuard: "RECORDING_CONSENT_REQUIRED",
};

/** The next state of one notice for an event, or null when the event does not apply to it now. */
function nextConsent(consent: ConsentState<unknown>, event: Event, kind: ConsentKind): ConsentState<unknown> | null {
  const code = "code" in event ? event.code : undefined;
  const changed = "changed" in consent && consent.changed ? true : undefined;
  switch (event.type) {
    case kind.events.requested:
      return consent.status === "loading" || consent.status === "accepting" ? null : { status: "loading", changed };
    case kind.events.loaded:
      if (consent.status !== "loading" || !("policy" in event)) return null;
      return kind.satisfied(event.policy as never) ? { status: "satisfied" } : { status: "required", policy: event.policy, changed };
    case kind.events.failed:
      return consent.status === "loading" ? { status: "failed", during: "load", code } : null;
    case kind.events.accept:
      return consent.status === "required" ? { status: "accepting", policy: consent.policy, changed } : null;
    case kind.events.accepted:
      return consent.status === "accepting" ? { status: "satisfied" } : null;
    case kind.events.refused:
      if (consent.status !== "accepting") return null;
      if (code && kind.reread.includes(code)) return { status: "unchecked", changed: code === "INVALID_RECORDING_CONSENT" || undefined };
      return { status: "failed", during: "accept", policy: consent.policy, code };
    default:
      return null;
  }
}

/**
 * The consent screen holds both notices. Each is read, asked and accepted on its own (the exam service stores them
 * apart, with their own versions); the student leaves the screen once neither needs anything more.
 */
function reduceConsent(state: MachineState, event: Event): MachineState {
  const kind = event.type.startsWith("ACTIVITY_") ? ACTIVITY : event.type.startsWith("RECORDING_") ? RECORDING : null;
  if (!kind) return state;
  const { context } = state;
  const next = nextConsent(context[kind.key] as ConsentState<unknown>, event, kind);
  if (!next) return state;
  const updated = { ...context, [kind.key]: next } as Context;
  // The start was refused for missing consent, yet the fresh read says it is on file. Starting again would go round
  // in a loop, so the refusal is shown instead and the student retries from there.
  if (event.type === kind.events.loaded && next.status === "satisfied" && kind.loopGuard && context.startRefusal === kind.loopGuard)
    return at("startError", { ...updated, error: "refused" });
  if (updated.activity.status !== "satisfied" || updated.recording.status !== "satisfied") return at("consent", updated);
  // Nothing left to accept: continue to wherever the latest entry status leads.
  const done = { ...updated, startRefusal: null };
  return done.entryStatus ? fromEntryStatus(done, done.entryStatus) : at("loading", done);
}

function fromEntryStatus(context: Context, status: EntryStatus): MachineState {
  const base = { ...context, entryStatus: status, error: null };
  switch (status.state) {
    case "Unavailable":
      // Held, not ended: wait on the blocked check-in screen and keep polling until the exam service lets them in.
      if (isHeldEntry(status)) return at("waitCheckIn", base);
      return at("ended", { ...base, endedReason: status.scheduleStatus === "Cancelled" ? "cancelled" : "unavailable" });
    case "Submitted": return at("ended", { ...base, endedReason: "submitted" });
    case "CheckedOut": return at("ended", { ...base, endedReason: "checkedOut" });
    case "WaitingForOpen": return at(permitsWaiting(status) ? afterDevices(context, "waitOpen") : "waitCheckIn", base);
    case "ReadyToStart": {
      if (!permitsAdmission(status)) return at("ended", { ...base, endedReason: "unavailable" });
      return at(afterDevices(base, "ready"), base);
    }
    case "InProgress": {
      if (!permitsAdmission(status)) return at("ended", { ...base, endedReason: "unavailable" });
      // Started before a crash or a lost connection: the device check this computer already passed still holds.
      const resumed = base.deviceResult || !base.resumeDevices ? base : { ...base, deviceResult: base.resumeDevices };
      return at(afterDevices(resumed, "ready"), resumed);
    }
    // NotCheckedIn, Absent and any state the desktop does not recognise: wait on the check-in screen and keep polling.
    default:
      return at("waitCheckIn", base);
  }
}

/**
 * After submitting, the lecturer checks the student out of the room (the exam service accepts check-out only once the
 * attempt is submitted). Until then the student waits: on the receipt (still `inExam`) or on the ended screen.
 */
export function waitingForCheckOut(state: MachineState): boolean {
  const { step, context } = state;
  return (step === "inExam" || (step === "ended" && context.endedReason === "submitted"))
    && Boolean(context.enrollment) && context.entryStatus?.state !== "CheckedOut";
}

/**
 * Development builds only: the screen before this one. Device results and consent reads are cleared so the next
 * status read does not skip straight past the screen again. Nothing goes back past exam choice or into the exam.
 */
export function stepBack(state: MachineState): MachineState {
  const { step, context } = state;
  switch (step) {
    case "waitCheckIn":
      return at("confirmExam", { ...context, enrollment: null, entryStatus: null, deviceResult: null, resumeDevices: null,
        activity: unchecked, recording: unchecked, error: null, startRefusal: null });
    case "devices":
      return at("waitCheckIn", { ...context, deviceResult: null, error: null });
    case "consent":
    case "waitOpen":
    case "ready":
    case "startError":
      return at("devices", { ...context, deviceResult: null, resumeDevices: null, activity: unchecked, recording: unchecked,
        error: null, startRefusal: null });
    default:
      return state;
  }
}

/** True when the development Back button has a screen to go back to. */
export function canStepBack(state: MachineState): boolean {
  return stepBack(state) !== state;
}

export function reduce(state: MachineState, event: Event): MachineState {
  const { step } = state;

  // Toàn cục: đăng xuất luôn về đầu.
  if (event.type === "SIGNED_OUT") return initialState;
  if (event.type === "DEV_STEP_BACK") return stepBack(state);
  if (event.type === "CONFIRMATION_CANCELLED") return at(step, { ...state.context, confirmingId: null });
  if (event.type === "CHECK_OUT_STATUS_LOADED") {
    if (!waitingForCheckOut(state) || event.status.examScheduleId !== state.context.enrollment?.scheduleId) return state;
    const context = { ...state.context, entryStatus: event.status };
    // The receipt stays on screen (its lockdown release may still be in hand); the ended screen moves on.
    if (step === "ended" && event.status.state === "CheckedOut") return at("ended", { ...context, endedReason: "checkedOut" });
    return at(step, context);
  }
  if (event.type === "CONFIRMATION_CHECKING" && step === "confirmExam") {
    return at(step, { ...state.context, confirmingId: event.id });
  }
  if (event.type === "AVAILABILITY_LOADED" && ["loading", "confirmExam", "noExam"].includes(step) && !state.context.enrollment) {
    const availableIds = event.enrollments.map(examChoiceId);
    return at(availableIds.length || event.failed ? "confirmExam" : "noExam", {
      ...state.context, enrollments: event.enrollments, availableIds,
      availabilityStatuses: event.statuses, confirmingId: null, error: event.failed ? "availability" : null,
    });
  }

  // Schedule reads are full authoritative snapshots, never provisional push events.
  if (state.context.enrollment && !["signIn", "inExam", "ended", "confirmExam"].includes(step)) {
    if (event.type === "ENTRY_STATUS_LOADED") {
      if (event.status.examScheduleId !== state.context.enrollment.scheduleId) return state;
      const next = fromEntryStatus(state.context, event.status);
      // Still eligible while admission is in flight or stopped: stay put, and keep why it stopped (a newer status
      // does not answer a pending rules review or a failed start).
      if (next.step === "ready" && (step === "starting" || step === "startError")) return at(step, { ...next.context, error: state.context.error });
      // Refused as not open: the start route needs an opening time, so keep waiting until the room has one.
      if (next.step === "ready" && step === "waitOpen" && state.context.startRefusal && !event.status.openedAt) return at(step, next.context);
      // A refusal only explains the screen it sent the student to.
      return next.step === step ? next : at(next.step, { ...next.context, startRefusal: null });
    }
    if (event.type === "ENTRY_STATUS_FAILED") return at("loading", { ...state.context, entryStatus: null, error: "load" });
    if (event.type === "LOCAL_DEVICES_DONE" && step === "devices" && state.context.entryStatus) {
      if (!event.result.audioOk) return state;
      return fromEntryStatus({ ...state.context, deviceResult: event.result }, state.context.entryStatus);
    }
  }

  const context = state.context;
  const keep = (): MachineState => state;

  if (step === "consent") return reduceConsent(state, event);

  switch (step) {
    case "signIn":
      if (event.type === "SIGNED_IN") return at("loading", { ...context, error: null });
      return keep();

    case "gestureUpdate": {
      const phase = context.gestureUpdatePhase;
      const left = (): MachineState => at("loading", { ...context, gestureUpdate: null, gestureUpdatePhase: null, error: null });
      if (event.type === "GESTURE_UPDATE_DOWNLOADING" && phase === "failed") return at(step, { ...context, gestureUpdatePhase: "downloading" });
      if (event.type === "GESTURE_UPDATE_DOWNLOADED" && phase === "downloading")
        return at(step, { ...context, gestureUpdate: event.configuration, gestureUpdatePhase: "installed" });
      if (event.type === "GESTURE_UPDATE_FAILED" && phase === "downloading") return at(step, { ...context, gestureUpdatePhase: "failed" });
      if (event.type === "GESTURE_UPDATE_NOT_NEEDED" && phase === "downloading") return left();
      // Never on with the old settings: only once the new ones are installed (BR-26).
      if (event.type === "GESTURE_UPDATE_INSTALLED" && phase === "installed") return left();
      return keep();
    }

    case "loading":
      switch (event.type) {
        case "GESTURE_UPDATE_REQUIRED":
          // Only straight after sign-in, before any exam is chosen.
          return context.enrollment ? keep() : at("gestureUpdate", { ...context, gestureUpdate: event.configuration,
            gestureUpdatePhase: event.configuration ? "downloading" : "failed" });
        case "LOAD_RETRIED":
          return at("loading", { ...context, error: null });
        case "ENTRY_UNAVAILABLE":
          return at("confirmExam", { ...context, error: "entryUnavailable" });
        default:
          return keep();
      }

    case "confirmExam":
      if (event.type === "SCHEDULES_REQUESTED") return at("loading", { ...context, enrollment: null, error: null });
      if (event.type === "SCHEDULE_CONFIRMED") {
        const id = event.scheduleId;
        if (!context.availableIds.includes(id)) return keep();
        const enrollment = context.enrollments.find((e) => examChoiceId(e) === id);
        if (!enrollment) return keep();
        return at("loading", { ...context, enrollment, entryStatus: null, deviceResult: null, resumeDevices: event.resumeDevices ?? null,
          attempt: null, error: null, activity: unchecked, recording: unchecked });
      }
      return keep();

    case "noExam":
      if (event.type === "SCHEDULES_REQUESTED") return at("loading", { ...context, enrollment: null, error: null });
      return keep();

    case "waitCheckIn":
      // Đổi ca chỉ có nghĩa khi có nhiều ca chọn được (spec TD-03).
      if (event.type === "CHOOSE_ANOTHER" && context.availableIds.length > 1) {
        return at("confirmExam", { ...context, enrollment: null, entryStatus: null, deviceResult: null, resumeDevices: null,
          activity: unchecked, recording: unchecked });
      }
      return keep();

    case "devices":
    case "waitOpen":
      return keep();

    case "ready":
      if (event.type === "START_REQUESTED" && context.deviceResult && context.entryStatus)
        return at("starting", { ...context, error: null, startRefusal: null });
      return keep();

    case "startError":
      if (event.type === "START_REQUESTED") return at("starting", { ...context, error: null, startRefusal: null });
      return keep();

    case "starting":
      if (event.type === "START_OK") {
        return at("inExam", { ...context, attempt: event.attempt, error: null });
      }
      if (event.type === "START_FAILED") return at("startError", { ...context, error: "start" });
      if (event.type === "START_NEEDS_REVIEW") return at("startError", { ...context, error: "review" });
      if (event.type === "START_REFUSED") {
        // Not open yet: back to the polling waiting screen. Consent missing: ask for it again from a fresh policy read.
        // Anything else needs a person, so it stays on the error screen.
        const outcome = startRefusalOutcome(event.refusal);
        if (outcome === "wait") return at("waitOpen", { ...context, error: null, startRefusal: event.refusal });
        if (outcome === "consent") return at("consent", { ...context, error: null, startRefusal: event.refusal, activity: unchecked });
        if (outcome === "recording-consent")
          return at("consent", { ...context, error: null, startRefusal: event.refusal, recording: unchecked });
        return at("startError", { ...context, error: "refused", startRefusal: event.refusal });
      }
      return keep();

    case "inExam":
    case "ended":
      return keep();
  }
}

export { initialState };
