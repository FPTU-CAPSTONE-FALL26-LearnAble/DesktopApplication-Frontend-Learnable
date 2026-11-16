/**
 * Test-day — reducer THUẦN (Test-Day Screen-Flow Spec v2 §1, §4, §5).
 *
 * Không gọi mạng, không nói, không hẹn giờ: controller lo tác dụng phụ. Bất biến:
 * - không nhảy bước (BR-11): chỉ chuyển theo bảng dưới, sự kiện sai bước bị bỏ;
 * - admission only after the authoritative entry status permits it and devices were checked IN THIS RUN;
 * - vào lại sau crash: kiểm thiết bị luôn chạy lại (spec §5).
 */
import { permitsAdmission, permitsWaiting, type EntryStatus } from "@shared/domain/entry-status";
import { examChoiceId } from "@shared/domain/enrollment";
import { startRefusalOutcome } from "@shared/domain/start-refusal";
import { activityConsentSatisfied } from "@shared/domain/activity";
import {
  initialState,
  type Context,
  type Event,
  type MachineState,
  type Step,
} from "./types";

function at(step: Step, context: Context): MachineState {
  return { step, context };
}

/** After the device check: ask for activity consent first unless nothing needs accepting. */
function afterDevices(context: Context, next: "waitOpen" | "ready"): Step {
  if (!context.deviceResult) return "devices";
  return context.activity.status === "satisfied" ? next : "consent";
}

const unchecked: Context["activity"] = { status: "unchecked" };

function fromEntryStatus(context: Context, status: EntryStatus): MachineState {
  const base = { ...context, entryStatus: status, error: null };
  switch (status.state) {
    case "Unavailable": return at("ended", { ...base, endedReason: status.scheduleStatus === "Cancelled" ? "cancelled" : "unavailable" });
    case "Submitted": return at("ended", { ...base, endedReason: "submitted" });
    case "CheckedOut": return at("ended", { ...base, endedReason: "checkedOut" });
    case "WaitingForOpen": return at(permitsWaiting(status) ? afterDevices(context, "waitOpen") : "waitCheckIn", base);
    case "ReadyToStart":
    case "InProgress": {
      if (!permitsAdmission(status)) return at("ended", { ...base, endedReason: "unavailable" });
      return at(afterDevices(context, "ready"), base);
    }
    // NotCheckedIn, Absent and any state the desktop does not recognise: wait on the check-in screen and keep polling.
    default:
      return at("waitCheckIn", base);
  }
}

export function reduce(state: MachineState, event: Event): MachineState {
  const { step } = state;

  // Toàn cục: đăng xuất luôn về đầu.
  if (event.type === "SIGNED_OUT") return initialState;
  if (event.type === "CONFIRMATION_CANCELLED") return at(step, { ...state.context, confirmingId: null });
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

  if (step === "consent") {
    const activity = context.activity;
    /** Nothing left to accept: continue to wherever the latest entry status leads. */
    const satisfied = (): MachineState => {
      const next = { ...context, activity: { status: "satisfied" as const }, startRefusal: null };
      return next.entryStatus ? fromEntryStatus(next, next.entryStatus) : at("loading", next);
    };
    switch (event.type) {
      case "ACTIVITY_POLICY_REQUESTED":
        return activity.status === "loading" || activity.status === "accepting" ? keep() : at(step, { ...context, activity: { status: "loading" } });
      case "ACTIVITY_POLICY_LOADED":
        if (activity.status !== "loading") return keep();
        return activityConsentSatisfied(event.policy) ? satisfied() : at(step, { ...context, activity: { status: "required", policy: event.policy } });
      case "ACTIVITY_POLICY_FAILED":
        return activity.status === "loading" ? at(step, { ...context, activity: { status: "failed", during: "load", code: event.code } }) : keep();
      case "ACTIVITY_CONSENT_REQUESTED":
        return activity.status === "required" ? at(step, { ...context, activity: { status: "accepting", policy: activity.policy } }) : keep();
      case "ACTIVITY_CONSENT_ACCEPTED":
        return activity.status === "accepting" ? satisfied() : keep();
      case "ACTIVITY_CONSENT_FAILED":
        return activity.status === "accepting"
          ? at(step, { ...context, activity: { status: "failed", during: "accept", policy: activity.policy, code: event.code } }) : keep();
      default:
        return keep();
    }
  }

  switch (step) {
    case "signIn":
      if (event.type === "SIGNED_IN") return at("loading", { ...context, error: null });
      return keep();

    case "gestureUpdate":
      if (event.type === "GESTURE_UPDATE_INSTALLED") return at("loading", { ...context, gestureUpdate: null, error: null });
      return keep();

    case "loading":
      switch (event.type) {
        case "GESTURE_UPDATE_REQUIRED":
          // Only straight after sign-in, before any exam is chosen.
          return context.enrollment ? keep() : at("gestureUpdate", { ...context, gestureUpdate: event.configuration });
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
        return at("loading", { ...context, enrollment, entryStatus: null, deviceResult: null, attempt: null, error: null, activity: unchecked });
      }
      return keep();

    case "noExam":
      if (event.type === "SCHEDULES_REQUESTED") return at("loading", { ...context, enrollment: null, error: null });
      return keep();

    case "waitCheckIn":
      // Đổi ca chỉ có nghĩa khi có nhiều ca chọn được (spec TD-03).
      if (event.type === "CHOOSE_ANOTHER" && context.availableIds.length > 1) {
        return at("confirmExam", { ...context, enrollment: null, entryStatus: null, deviceResult: null, activity: unchecked });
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
        return at("startError", { ...context, error: "refused", startRefusal: event.refusal });
      }
      return keep();

    case "inExam":
    case "ended":
      return keep();
  }
}

export { initialState };
