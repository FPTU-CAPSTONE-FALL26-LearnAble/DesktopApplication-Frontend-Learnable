import type { DeviceResult } from "@shared/domain/devices";
export type { DeviceResult } from "@shared/domain/devices";
/**
 * Test-day flow (TD-01 → TD-05) — kiểu dữ liệu của máy trạng thái thuần.
 *
 * Cùng cách tách với device check: reducer ĐỒNG BỘ (testDayMachine.ts) + controller
 * BẤT ĐỒNG BỘ (controller.ts) gọi API qua port rồi dispatch kết quả.
 * Máy là nơi DUY NHẤT quyết định "sinh viên đang ở bước nào": route chỉ render
 * theo nó, guard đẩy mọi deep link về đúng bước (BR-11, UC-18).
 */
import type { PlayerAttempt } from "@shared/domain/exam";
import type { EntryStatus } from "@shared/domain/entry-status";
import type { ExamChoice } from "@shared/domain/enrollment";
import type { ServerClock } from "@/lib/time/serverClock";
import type { StartRefusal } from "@shared/domain/start-refusal";
import type { ActivityPolicy } from "@shared/domain/activity";
import type { RecordingPolicy } from "@shared/domain/recording";
import type { GestureConfiguration } from "@shared/contracts/gestureConfiguration";

export type Step =
  | "signIn" // TD-01
  | "gestureUpdate" // The university changed the hand gesture settings: this computer must update before continuing.
  | "loading" // đang tải ca thi / trạng thái (màn hiện tại giữ nguyên)
  | "confirmExam" // TD-02 (1 hoặc nhiều ca)
  | "noExam" // TD-02 — không có ca nào bây giờ
  | "waitCheckIn" // TD-03
  | "devices" // TD-04
  | "consent" // Activity record and camera recording consent, on one screen, when the exam service requires either.
  | "waitOpen" // TD-05 — chờ mở đề
  | "ready" // Transient eligibility; the controller opens the attempt automatically.
  | "starting" // TD-05 — admission in flight
  | "startError" // Admission could not be confirmed; retry reconciles server status.
  | "inExam" // SCR-23
  | "ended"; // hết ca / bị hủy / đã nộp

export type EndedReason = "shiftEnded" | "cancelled" | "submitted" | "checkedOut" | "unavailable";

export type TestDayError =
  | "availability"
  | "load" // không tải được ca thi / trạng thái
  | "entryUnavailable"
  | "start" // admission could not be confirmed: the exam service could not be reached
  | "review" // admission waits for the student to review the exam rules (pre-flight); expected, not a failure
  | "refused"; // the exam service refused to start the attempt for a stable reason

/** Downloading the university's settings, installed on this computer, or the download failed (retried by itself). */
export type GestureUpdatePhase = "downloading" | "installed" | "failed";

/** What the flow keeps across steps (the TD-04 result is handed to the exam screen). */
export interface Context {
  /** Verified eligible schedule choices. */
  enrollments: ExamChoice[];
  /** Choice identities permitted by authoritative availability reads. */
  availableIds: string[];
  /** Ca đã xác nhận ở TD-02. */
  enrollment: ExamChoice | null;
  entryStatus: EntryStatus | null;
  availabilityStatuses?: Record<string, EntryStatus>;
  confirmingId?: string | null;
  deviceResult: DeviceResult | null;
  /**
   * The device check this computer passed before the attempt started, kept for a crash or a lost connection: an
   * attempt already in progress resumes straight into the exam with it instead of checking the devices again (UC-18).
   */
  resumeDevices?: DeviceResult | null;
  attempt: PlayerAttempt | null;
  error: TestDayError | null;
  endedReason: EndedReason | null;
  /** The exam service's last start refusal, kept while the student stays on the screen it sent them to. */
  startRefusal?: StartRefusal | null;
  /** Activity logging consent for the selected schedule. Admission waits until it is satisfied. */
  activity: ActivityConsentState;
  /** Camera recording consent for the selected schedule. Asked on the same screen; admission waits for both. */
  recording: RecordingConsentState;
  /**
   * Step `gestureUpdate`: the university's configuration being installed on this computer (null while it could not be
   * read), and where the update stands. The student cannot continue with the old settings (UC-68, BR-26).
   */
  gestureUpdate?: GestureConfiguration | null;
  gestureUpdatePhase?: GestureUpdatePhase | null;
}

/**
 * - `unchecked`: the policy has not been read for this schedule (or must be read again).
 * - `loading` / `accepting`: a read or the acceptance is in flight.
 * - `required`: the policy applies and this version is not accepted yet; the student is asked.
 * - `failed`: the read or the acceptance did not succeed; the student can try again.
 * - `satisfied`: nothing applies, or this version is accepted.
 *
 * `changed` marks a policy read again because the version the student agreed to was no longer the current one.
 */
export type ConsentState<P> =
  | { status: "unchecked" | "loading" | "satisfied"; changed?: boolean }
  | { status: "required" | "accepting"; policy: P; changed?: boolean }
  | { status: "failed"; during: "load" | "accept"; policy?: P; code?: string };

export type ActivityConsentState = ConsentState<ActivityPolicy>;
export type RecordingConsentState = ConsentState<RecordingPolicy>;

export interface MachineState {
  step: Step;
  context: Context;
}

export type Event =
  | { type: "SIGNED_IN" }
  | { type: "SIGNED_OUT" }
  /** The installed settings differ from the university's, or the university's could not be read (null). */
  | { type: "GESTURE_UPDATE_REQUIRED"; configuration: GestureConfiguration | null }
  | { type: "GESTURE_UPDATE_DOWNLOADING" }
  | { type: "GESTURE_UPDATE_DOWNLOADED"; configuration: GestureConfiguration }
  | { type: "GESTURE_UPDATE_FAILED" }
  /** A retried read found this computer already current: nothing to install. */
  | { type: "GESTURE_UPDATE_NOT_NEEDED" }
  /** The student continues after the update was installed. */
  | { type: "GESTURE_UPDATE_INSTALLED" }
  | { type: "CONFIRMATION_CHECKING"; id: string }
  | { type: "CONFIRMATION_CANCELLED" }
  | { type: "AVAILABILITY_LOADED"; enrollments: ExamChoice[]; statuses: Record<string, EntryStatus>; failed: boolean }
  | { type: "LOAD_RETRIED" }
  | { type: "SCHEDULE_CONFIRMED"; scheduleId: string; resumeDevices?: DeviceResult | null }
  | { type: "ENTRY_UNAVAILABLE" }
  | { type: "ENTRY_STATUS_LOADED"; status: EntryStatus }
  | { type: "ENTRY_STATUS_FAILED" }
  /** A read while the student waits for the lecturer to check them out after submitting. Never leaves the exam view. */
  | { type: "CHECK_OUT_STATUS_LOADED"; status: EntryStatus }
  | { type: "LOCAL_DEVICES_DONE"; result: DeviceResult }
  | { type: "SCHEDULES_REQUESTED" }
  | { type: "CHOOSE_ANOTHER" }
  /** Development builds only: go back one screen to look at it again. */
  | { type: "DEV_STEP_BACK" }
  | { type: "START_REQUESTED" }
  | { type: "START_OK"; attempt: PlayerAttempt }
  | { type: "START_FAILED" }
  | { type: "START_NEEDS_REVIEW" }
  | { type: "START_REFUSED"; refusal: StartRefusal }
  | { type: "ACTIVITY_POLICY_REQUESTED" }
  | { type: "ACTIVITY_POLICY_LOADED"; policy: ActivityPolicy }
  | { type: "ACTIVITY_POLICY_FAILED"; code?: string }
  | { type: "ACTIVITY_CONSENT_REQUESTED" }
  | { type: "ACTIVITY_CONSENT_ACCEPTED" }
  | { type: "ACTIVITY_CONSENT_FAILED"; code?: string }
  | { type: "RECORDING_POLICY_REQUESTED" }
  | { type: "RECORDING_POLICY_LOADED"; policy: RecordingPolicy }
  | { type: "RECORDING_POLICY_FAILED"; code?: string }
  | { type: "RECORDING_CONSENT_REQUESTED" }
  | { type: "RECORDING_CONSENT_ACCEPTED" }
  | { type: "RECORDING_CONSENT_FAILED"; code?: string };

/** Các port controller phụ thuộc — bản thật ở runtime.ts, bản test là fake. */
export interface TestDayPorts {
  /** Main admits the student to the schedule's attempt; without it the flow cannot start an attempt. */
  protectedAdmission?: (scheduleId: string, preflightId?: string) => Promise<PlayerAttempt>;
  api: {
    listTodaySchedules(): Promise<ExamChoice[]>;
    getScheduleStatus?(scheduleId: string, clock?: Pick<ServerClock, "sync">, signal?: AbortSignal): Promise<EntryStatus>;
    /** Absent: the exam service is not asked about activity logging and nothing needs accepting. */
    getActivityPolicy?(scheduleId: string, signal?: AbortSignal): Promise<ActivityPolicy>;
    acceptActivityConsent?(scheduleId: string, policyVersion: string, signal?: AbortSignal): Promise<unknown>;
    /** Absent: the exam service is not asked about camera recording and nothing needs accepting. */
    getRecordingPolicy?(scheduleId: string, signal?: AbortSignal): Promise<RecordingPolicy>;
    acceptRecordingConsent?(scheduleId: string, policyVersion: string, signal?: AbortSignal): Promise<unknown>;
  };
  /** Absent: gesture settings are not checked at sign-in (the installed or built-in settings are used). */
  gestures?: {
    /** The university's current configuration, or null when it cannot be read. Never rejects. */
    latest(): Promise<GestureConfiguration | null>;
    /** The configuration installed on this computer, or null. */
    installed(): GestureConfiguration | null;
    install(configuration: GestureConfiguration): void;
  };
  /** Absent: nothing is kept on this computer, so an attempt in progress checks the devices again before resuming. */
  resume?: {
    /** The device check saved on this computer for the signed-in student and this schedule, or null. */
    savedDevices(scheduleId: string): DeviceResult | null;
    saveDevices(scheduleId: string, result: DeviceResult): void;
    clearDevices(scheduleId: string): void;
  };
}

export interface TestDayController {
  signedIn(): Promise<void>;
  /** The student continues once the university's new gesture settings are installed on this computer. */
  updateGestureSettings(): Promise<void>;
  /** Downloads the university's gesture settings again after a failed download (it is also retried by itself). */
  retryGestureUpdate(): Promise<void>;
  retryLoad(): Promise<void>;
  refreshSchedules(): Promise<void>;
  confirmExam(choiceId: string): Promise<void>;
  chooseAnother(devStepBack?: boolean): void;
  devicesDone(result: DeviceResult): Promise<void>;
  /** Read again whichever notice failed to load or to save. */
  retryConsent(): Promise<void>;
  /** The student agrees to every notice shown on the consent screen: each is saved in turn, activity first. */
  acceptConsent(): Promise<void>;
  /** Recovery only: reconcile an existing attempt before retrying admission. */
  retryStart(preflightId?: string): Promise<void>;
  signOut(): void;
  dispose(): void;
}

export const initialContext: Context = {
  enrollments: [],
  availableIds: [],
  enrollment: null,
  entryStatus: null,
  deviceResult: null,
  attempt: null,
  error: null,
  endedReason: null,
  activity: { status: "unchecked" },
  recording: { status: "unchecked" },
};

export const initialState: MachineState = { step: "signIn", context: initialContext };
