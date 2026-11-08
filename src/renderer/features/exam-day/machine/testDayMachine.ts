/**
 * Test-day — reducer THUẦN (Test-Day Screen-Flow Spec v2 §1, §4, §5).
 *
 * Không gọi mạng, không nói, không hẹn giờ: controller lo tác dụng phụ. Bất biến:
 * - không nhảy bước (BR-11): chỉ chuyển theo bảng dưới, sự kiện sai bước bị bỏ;
 * - Start chỉ khi đã điểm danh, đã kiểm thiết bị TRONG LẦN CHẠY NÀY và đề đã mở;
 * - vào lại sau crash: kiểm thiết bị luôn chạy lại, chỉ phiên đang dở mới vào
 *   thẳng màn thi (spec §5).
 */
import { applyEvent } from "@/lib/realtime/enrollmentEvents";
import { permitsAdmission, type EntryStatus } from "@shared/domain/entry-status";
import { examChoiceId, type ExamChoice, type EnrollmentStatus } from "@shared/domain/enrollment";
import {
  initialState,
  type Context,
  type Event,
  type MachineState,
  type Step,
} from "./types";

const DONE_STATUSES = new Set<EnrollmentStatus["status"]>(["submitted", "checkedOut", "cancelled"]);

/** Ca chọn được ngay bây giờ: trong cửa sổ điểm danh, chưa hết ca, chưa xong. */
export function isAvailableNow(enrollment: ExamChoice, now: number): boolean {
  // Any authorized schedule can be selected. Only entry status can grant entry.
  if (enrollment.enrollmentId === null) return true;
  return (
    !DONE_STATUSES.has(enrollment.status) &&
    now >= Date.parse(enrollment.checkInOpensAt) &&
    now < Date.parse(enrollment.shiftEnd)
  );
}

/** Bước ứng với một trạng thái server, cho ca đã xác nhận. */
export function stepForStatus(
  status: EnrollmentStatus,
  context: Pick<Context, "deviceResult">,
): { step: Step; endedReason: Context["endedReason"] } {
  if (status.status === "inProgress") return { step: status.sessionId?.trim() ? "inExam" : "startError", endedReason: null };
  if (status.status === "cancelled") return { step: "ended", endedReason: "cancelled" };
  if (status.status === "submitted" || status.status === "checkedOut") {
    return { step: "ended", endedReason: "submitted" };
  }
  if (status.shiftEnded) return { step: "ended", endedReason: "shiftEnded" };
  if (status.status === "notCheckedIn") return { step: "waitCheckIn", endedReason: null };
  // checkedIn / devicesChecked: kiểm thiết bị phải chạy lại trong lần chạy này.
  if (!context.deviceResult) return { step: "devices", endedReason: null };
  return { step: status.examOpen ? "ready" : "waitOpen", endedReason: null };
}

function at(step: Step, context: Context): MachineState {
  return { step, context };
}

function fromEntryStatus(context: Context, status: EntryStatus): MachineState {
  const base = { ...context, entryStatus: status, error: null };
  switch (status.state) {
    case "Unavailable": return at("ended", { ...base, endedReason: status.scheduleStatus === "Cancelled" ? "cancelled" : "unavailable" });
    case "Submitted": return at("ended", { ...base, endedReason: "submitted" });
    case "CheckedOut": return at("ended", { ...base, endedReason: "checkedOut" });
    case "NotCheckedIn": return at("waitCheckIn", base);
    case "WaitingForOpen": return at(status.canEnterWaitingRoom ? context.deviceResult ? "waitOpen" : "devices" : "waitCheckIn", base);
    case "ReadyToStart":
    case "InProgress": {
      if (!permitsAdmission(status)) return at("ended", { ...base, endedReason: "unavailable" });
      return at(context.deviceResult ? "ready" : "devices", base);
    }
  }
}

/** Áp sự kiện realtime lên bản chụp trạng thái (nếu đã có). */
function withEvent(context: Context, event: Event): Context {
  if (!context.status) return context;
  if (
    event.type === "CHECKED_IN" ||
    event.type === "EXAM_OPENED" ||
    event.type === "SHIFT_ENDED" ||
    event.type === "CANCELLED"
  ) {
    return { ...context, status: applyEvent(context.status, event) };
  }
  return context;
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
  if (state.context.enrollment?.scheduleId && !["signIn", "inExam", "ended", "confirmExam"].includes(step)) {
    if (event.type === "ENTRY_STATUS_LOADED") {
      if (event.status.examScheduleId !== state.context.enrollment.scheduleId) return state;
      const next = fromEntryStatus(state.context, event.status);
      if (next.step === "ready" && (step === "starting" || step === "startError")) return at(step, next.context);
      return next;
    }
    if (event.type === "ENTRY_STATUS_FAILED") return at("loading", { ...state.context, entryStatus: null, error: "load" });
    if (event.type === "LOCAL_DEVICES_DONE" && step === "devices" && state.context.entryStatus) {
      if (!event.result.audioOk) return state;
      return fromEntryStatus({ ...state.context, deviceResult: event.result }, state.context.entryStatus);
    }
    if (["CHECKED_IN", "EXAM_OPENED", "SHIFT_ENDED", "CANCELLED", "DEVICES_DONE", "STATUS_LOADED"].includes(event.type)) return state;
  }

  const context = withEvent(state.context, event);
  /** Giữ bước; nhưng nếu sự kiện realtime đã đổi bản chụp thì giữ bản mới. */
  const keep = (): MachineState =>
    context === state.context ? state : at(step, context);

  // Toàn cục: hết ca / bị hủy kết thúc luồng — trừ khi đã vào thi (màn thi tự lo
  // nộp bài khi hết giờ) hoặc chưa có ca nào được xác nhận.
  if (
    (event.type === "SHIFT_ENDED" || event.type === "CANCELLED") &&
    context.enrollment &&
    step !== "inExam" &&
    step !== "signIn"
  ) {
    return at("ended", {
      ...context,
      error: null,
      endedReason: event.type === "CANCELLED" ? "cancelled" : "shiftEnded",
    });
  }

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
        case "ENROLLMENTS_LOADED": {
          const availableIds = event.enrollments
            .filter((e) => isAvailableNow(e, event.now))
            .map(examChoiceId);
          const base = { ...context, enrollments: event.enrollments, availableIds, error: null };
          // Phiên đang dở (crash) → chọn sẵn, controller tải trạng thái rồi vào thi.
          const resuming = event.enrollments.find((e) => e.status === "inProgress");
          if (resuming) return at("loading", { ...base, enrollment: resuming });
          return at(availableIds.length === 0 ? "noExam" : "confirmExam", base);
        }
        case "STATUS_LOADED": {
          if (!context.enrollment) return keep();
          const next = stepForStatus(event.status, context);
          return at(next.step, {
            ...context,
            status: event.status,
            sessionId: event.status.sessionId ?? context.sessionId,
            endedReason: next.endedReason,
            error: null,
          });
        }
        case "LOAD_FAILED":
          return at("loading", { ...context, error: "load" });
        default:
          return keep();
      }

    case "confirmExam":
      if (event.type === "SCHEDULES_REQUESTED") return at("loading", { ...context, enrollment: null, error: null });
      if (event.type === "EXAM_CONFIRMED" || event.type === "SCHEDULE_CONFIRMED") {
        const id = event.type === "SCHEDULE_CONFIRMED" ? event.scheduleId : event.enrollmentId;
        if (!context.availableIds.includes(id)) return keep();
        const enrollment = context.enrollments.find((e) => examChoiceId(e) === id);
        if (!enrollment) return keep();
        return at("loading", { ...context, enrollment, status: null, entryStatus: null, deviceResult: null, session: null, sessionId: null, error: null });
      }
      return keep();

    case "noExam":
      if (event.type === "SCHEDULES_REQUESTED") return at("loading", { ...context, enrollment: null, error: null });
      return keep();

    case "waitCheckIn":
      if (event.type === "CHECKED_IN") return at("devices", context);
      // Đổi ca chỉ có nghĩa khi có nhiều ca chọn được (spec TD-03).
      if (event.type === "CHOOSE_ANOTHER" && context.availableIds.length > 1) {
        return at("confirmExam", { ...context, enrollment: null, status: null, entryStatus: null, deviceResult: null });
      }
      return keep();

    case "devices":
      switch (event.type) {
        case "DEVICES_DONE": {
          const status = context.status
            ? { ...context.status, status: "devicesChecked" as const }
            : context.status;
          return at(status?.examOpen ? "ready" : "waitOpen", {
            ...context,
            status,
            deviceResult: event.result,
            flagged: event.flagged,
            error: null,
          });
        }
        case "DEVICE_REPORT_FAILED":
          return at("devices", { ...context, error: "deviceReport" });
        default:
          return keep();
      }

    case "waitOpen":
      if (event.type === "EXAM_OPENED") return at("ready", context);
      if (event.type === "STATUS_LOADED") return fromStatus(context, event.status);
      return keep();

    case "ready":
      if (event.type === "START_REQUESTED" && context.deviceResult && (context.entryStatus || context.status?.examOpen))
        return at("starting", { ...context, error: null });
      if (event.type === "STATUS_LOADED") return fromStatus(context, event.status);
      return at("ready", context);

    case "startError":
      if (event.type === "START_REQUESTED") return at("starting", { ...context, error: null });
      if (event.type === "EXAM_OPENED" && state.context.status?.examOpen === false)
        return at("ready", { ...context, error: null });
      if (event.type === "STATUS_LOADED") {
        const next = fromStatus(context, event.status);
        return next.step === "ready" ? at("startError", next.context) : next;
      }
      return keep();

    case "starting":
      if (event.type === "START_OK") {
        return at("inExam", {
          ...context,
          session: event.session,
          sessionId: event.session.sessionId,
          error: null,
        });
      }
      if (event.type === "START_FAILED") {
        return at("startError", { ...context, error: event.notStartable ? "notStartable" : "start" });
      }
      if (event.type === "STATUS_LOADED") {
        const next = fromStatus(context, event.status);
        return next.step === "ready" ? at("starting", next.context) : next;
      }
      return at("starting", context);

    case "inExam":
    case "ended":
      return at(step, context);
  }
}

/** Đọc lại trạng thái ở TD-05 (sau 409): tính lại bước, giữ lỗi để màn đọc. */
function fromStatus(context: Context, status: EnrollmentStatus): MachineState {
  const next = stepForStatus(status, context);
  return at(next.step, {
    ...context,
    status,
    sessionId: status.sessionId ?? context.sessionId,
    endedReason: next.endedReason,
  });
}

export { initialState };
