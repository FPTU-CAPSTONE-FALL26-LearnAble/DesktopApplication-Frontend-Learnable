import type { DeviceResult } from "@shared/domain/devices";
export type { DeviceResult } from "@shared/domain/devices";
/**
 * Test-day flow (TD-01 → TD-05) — kiểu dữ liệu của máy trạng thái thuần.
 *
 * Cùng cách tách với device check: reducer ĐỒNG BỘ (testDayMachine.ts) + controller
 * BẤT ĐỒNG BỘ (controller.ts) gọi API / realtime qua port rồi dispatch kết quả.
 * Máy là nơi DUY NHẤT quyết định "sinh viên đang ở bước nào": route chỉ render
 * theo nó, guard đẩy mọi deep link về đúng bước (BR-11, UC-18).
 */
import type { ExamSession } from "@shared/domain/exam";
import type { EntryStatus } from "@shared/domain/entry-status";
import type { DeviceCheckReport } from "@shared/domain/devices";
import type { ExamChoice, EnrollmentStatus } from "@shared/domain/enrollment";
import type { EnrollmentEvents } from "@/lib/realtime/enrollmentEvents";
import type { ServerClock } from "@/lib/time/serverClock";

export type Step =
  | "signIn" // TD-01
  | "loading" // đang tải ca thi / trạng thái (màn hiện tại giữ nguyên)
  | "confirmExam" // TD-02 (1 hoặc nhiều ca)
  | "noExam" // TD-02 — không có ca nào bây giờ
  | "waitCheckIn" // TD-03
  | "devices" // TD-04
  | "waitOpen" // TD-05 — chờ mở đề
  | "ready" // Transient eligibility; the controller opens the session automatically.
  | "starting" // TD-05 — đang gọi /start
  | "startError" // Admission could not be confirmed; retry reconciles server status.
  | "inExam" // SCR-23
  | "ended"; // hết ca / bị hủy / đã nộp

export type EndedReason = "shiftEnded" | "cancelled" | "submitted" | "checkedOut" | "unavailable";

export type TestDayError =
  | "availability"
  | "load" // không tải được ca thi / trạng thái
  | "entryUnavailable"
  | "deviceReport" // không gửi được kết quả kiểm thiết bị
  | "start" // /start lỗi server hoặc mạng
  | "notStartable"; // /start trả 409 — đọc lại trạng thái

/** Kết quả TD-04 mà luồng giữ lại (gửi server + đưa sang màn thi). */
export interface Context {
  /** Verified eligible schedule choices (legacy callers may include later enrollments). */
  enrollments: ExamChoice[];
  /** Choice identities permitted by authoritative availability reads. */
  availableIds: string[];
  /** Ca đã xác nhận ở TD-02. */
  enrollment: ExamChoice | null;
  /** Bản chụp trạng thái mới nhất của ca đã xác nhận. */
  status: EnrollmentStatus | null;
  entryStatus: EntryStatus | null;
  availabilityStatuses?: Record<string, EntryStatus>;
  confirmingId?: string | null;
  deviceResult: DeviceResult | null;
  /** Server báo phiên bị gắn cờ (không có camera). */
  flagged: boolean;
  session: ExamSession | null;
  /** id phiên đang dở (UC-18) khi chưa có `session` đầy đủ. */
  sessionId: string | null;
  error: TestDayError | null;
  endedReason: EndedReason | null;
}

export interface MachineState {
  step: Step;
  context: Context;
}

export type Event =
  | { type: "SIGNED_IN" }
  | { type: "SIGNED_OUT" }
  | { type: "CONFIRMATION_CHECKING"; id: string }
  | { type: "CONFIRMATION_CANCELLED" }
  | { type: "AVAILABILITY_LOADED"; enrollments: ExamChoice[]; statuses: Record<string, EntryStatus>; failed: boolean }
  | { type: "ENROLLMENTS_LOADED"; enrollments: ExamChoice[]; now: number }
  | { type: "LOAD_FAILED" }
  | { type: "LOAD_RETRIED" }
  | { type: "EXAM_CONFIRMED"; enrollmentId: string }
  | { type: "SCHEDULE_CONFIRMED"; scheduleId: string }
  | { type: "ENTRY_UNAVAILABLE" }
  | { type: "ENTRY_STATUS_LOADED"; status: EntryStatus }
  | { type: "ENTRY_STATUS_FAILED" }
  | { type: "LOCAL_DEVICES_DONE"; result: DeviceResult }
  | { type: "SCHEDULES_REQUESTED" }
  | { type: "CHOOSE_ANOTHER" }
  | { type: "STATUS_LOADED"; status: EnrollmentStatus }
  | { type: "DEVICES_DONE"; result: DeviceResult; flagged: boolean }
  | { type: "DEVICE_REPORT_FAILED" }
  | { type: "START_REQUESTED" }
  | { type: "START_OK"; session: ExamSession }
  | { type: "START_FAILED"; notStartable: boolean }
  // Đẩy từ lib/realtime (đã khử trùng lặp ở port).
  | { type: "CHECKED_IN" }
  | { type: "EXAM_OPENED" }
  | { type: "SHIFT_ENDED" }
  | { type: "CANCELLED" };

/** Các port controller phụ thuộc — bản thật ở runtime.ts, bản test là fake. */
export interface TestDayPorts {
  /** When configured, signed admission replaces legacy start and unsigned recovery. */
  protectedAdmission?: (enrollmentId: string, preflightId?: string) => Promise<ExamSession>;
  api: {
    listTodaySchedules(): Promise<ExamChoice[]>;
    getScheduleStatus?(scheduleId: string, clock?: Pick<ServerClock, "sync">, signal?: AbortSignal): Promise<EntryStatus>;
    getEnrollmentStatus(enrollmentId: string): Promise<EnrollmentStatus>;
    reportDeviceCheck(enrollmentId: string, body: DeviceCheckReport): Promise<{ flagged: boolean }>;
    startEnrollment(enrollmentId: string): Promise<ExamSession>;
    isNotStartable(error: unknown): boolean;
  };
  events: EnrollmentEvents;
  clock: Pick<ServerClock, "now">;
}

export const initialContext: Context = {
  enrollments: [],
  availableIds: [],
  enrollment: null,
  status: null,
  entryStatus: null,
  deviceResult: null,
  flagged: false,
  session: null,
  sessionId: null,
  error: null,
  endedReason: null,
};

export const initialState: MachineState = { step: "signIn", context: initialContext };
