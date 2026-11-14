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

function fromEntryStatus(context: Context, status: EntryStatus): MachineState {
  const base = { ...context, entryStatus: status, error: null };
  switch (status.state) {
    case "Unavailable": return at("ended", { ...base, endedReason: status.scheduleStatus === "Cancelled" ? "cancelled" : "unavailable" });
    case "Submitted": return at("ended", { ...base, endedReason: "submitted" });
    case "CheckedOut": return at("ended", { ...base, endedReason: "checkedOut" });
    case "WaitingForOpen": return at(permitsWaiting(status) ? context.deviceResult ? "waitOpen" : "devices" : "waitCheckIn", base);
    case "ReadyToStart":
    case "InProgress": {
      if (!permitsAdmission(status)) return at("ended", { ...base, endedReason: "unavailable" });
      return at(context.deviceResult ? "ready" : "devices", base);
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
      if (next.step === "ready" && (step === "starting" || step === "startError")) return at(step, next.context);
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

  switch (step) {
    case "signIn":
      if (event.type === "SIGNED_IN") return at("loading", { ...context, error: null });
      return keep();

    case "loading":
      switch (event.type) {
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
        return at("loading", { ...context, enrollment, entryStatus: null, deviceResult: null, attempt: null, error: null });
      }
      return keep();

    case "noExam":
      if (event.type === "SCHEDULES_REQUESTED") return at("loading", { ...context, enrollment: null, error: null });
      return keep();

    case "waitCheckIn":
      // Đổi ca chỉ có nghĩa khi có nhiều ca chọn được (spec TD-03).
      if (event.type === "CHOOSE_ANOTHER" && context.availableIds.length > 1) {
        return at("confirmExam", { ...context, enrollment: null, entryStatus: null, deviceResult: null });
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
      if (event.type === "START_REFUSED") {
        // Not open yet: back to the polling waiting screen. Anything else needs a person, so it stays on the error screen.
        return startRefusalOutcome(event.refusal) === "wait"
          ? at("waitOpen", { ...context, error: null, startRefusal: event.refusal })
          : at("startError", { ...context, error: "refused", startRefusal: event.refusal });
      }
      return keep();

    case "inExam":
    case "ended":
      return keep();
  }
}

export { initialState };
