/**
 * Exam activity logging consent (backend `ActivityConsentController`).
 *
 * When the exam service has activity logging switched on, it refuses to start an attempt until the student has accepted
 * the current policy version (`ACTIVITY_CONSENT_REQUIRED`). The desktop asks before admission instead of failing at it.
 */
export interface ActivityPolicy {
  /** Whether activity is logged for this schedule's attempt. When false nothing needs accepting. */
  enabled: boolean;
  /** The exact version the consent must name; accepting another version is refused. */
  policyVersion: string;
  retentionDays: number;
  /** True only when consent for this exact version is already on file. */
  consentAccepted: boolean;
  uploadGraceSeconds: number;
  maxBatchSize: number;
  maxMetadataBytes: number;
  flushIntervalSeconds: number;
  flushJitterSeconds: number;
  eventTypes: string[];
}

export interface ActivityConsent {
  scheduleId: string;
  consentAt: string;
  policyVersion: string;
}

/** Nothing to accept: logging is off, or this version was already accepted. */
export const activityConsentSatisfied = (policy: ActivityPolicy) => !policy.enabled || policy.consentAccepted;

/**
 * Activity logging upload (backend `ExamActivitiesController`): one session per app launch, then batches of events.
 * Every event type and metadata value below mirrors the backend's allow-list exactly; anything else is refused there
 * (`INVALID_ACTIVITY_METADATA`), so an event that cannot be sent cannot be built here either.
 * Never carries key streams, clipboard contents, answers, file paths or window titles.
 */
export type ActivityOutcome = "Allowed" | "Blocked" | "Observed";
export type ActivityShortcut = "CTRL_C" | "CTRL_V" | "CTRL_X" | "CTRL_A" | "ALT_TAB" | "ALT_F4" | "WIN_KEY" | "PRINT_SCREEN"
  | "CMD_C" | "CMD_V" | "CMD_X" | "CMD_TAB";
export type ActivityPlatform = "Windows" | "macOS" | "Linux";
export type NetworkReason = "Offline" | "Timeout" | "ConnectionLost" | "Unknown";

/** Event code → the metadata it may carry. `Record<string, never>` is an event without metadata. */
export interface ActivityEventMap {
  APP_SESSION_STARTED: Record<string, never>;
  APP_SESSION_RECOVERED: { reasonCode?: "AppRestart" | "CrashRecovery" | "Reconnect" | "Unknown" };
  APP_SESSION_ENDED: { reasonCode?: "Submitted" | "DeadlineReached" | "AppClosed" | "Unknown" };
  QUESTION_OPENED: { attemptQuestionId: string };
  ANSWER_CHANGED: { attemptQuestionId: string; answerOperationId?: string };
  SUBMIT_REQUESTED: Record<string, never>;
  EXAM_WINDOW_FOCUS_LOST: Record<string, never>;
  EXAM_WINDOW_FOCUS_GAINED: Record<string, never>;
  EXAM_WINDOW_MINIMIZED: Record<string, never>;
  EXAM_WINDOW_RESTORED: Record<string, never>;
  FULLSCREEN_EXITED: Record<string, never>;
  FULLSCREEN_ENTERED: Record<string, never>;
  KEY_SHORTCUT_USED: { shortcut: ActivityShortcut; outcome: ActivityOutcome };
  COPY_ATTEMPTED: { outcome: ActivityOutcome };
  PASTE_ATTEMPTED: { outcome: ActivityOutcome };
  CUT_ATTEMPTED: { outcome: ActivityOutcome };
  FOREGROUND_APP_CHANGED: { processName: string; platform?: ActivityPlatform };
  MONITORED_APP_STARTED: { processName: string; platform?: ActivityPlatform; ruleId?: string };
  MONITORED_APP_STOPPED: { processName: string; platform?: ActivityPlatform; ruleId?: string };
  NETWORK_DISCONNECTED: { reasonCode?: NetworkReason };
  NETWORK_RECONNECTED: { reasonCode?: NetworkReason };
  CAMERA_UNAVAILABLE: { reasonCode: "DeviceMissing" | "PermissionDenied" | "DeviceBusy" | "DeviceDisconnected" | "Unknown" };
  CAMERA_RESTORED: Record<string, never>;
  RECORDING_INTERRUPTED: { reasonCode: "EncoderError" | "StorageFull" | "DeviceLost" | "AppSuspended" | "Unknown" };
  RECORDING_RESUMED: Record<string, never>;
  /** No one has been in the camera frame for a while (the moment MSG16 is said). */
  PERSON_NOT_DETECTED: Record<string, never>;
  /** The student is back in frame after PERSON_NOT_DETECTED. */
  PERSON_DETECTED: Record<string, never>;
  /** More than one person has been in frame for a while; the exam service flags the session. */
  MULTIPLE_PERSONS_DETECTED: Record<string, never>;
  /** Only one person is in frame again. */
  MULTIPLE_PERSONS_CLEARED: Record<string, never>;
}
export type ActivityEventType = keyof ActivityEventMap;
/** One observation, before the recorder numbers and times it. */
export type ActivitySignal = { [K in ActivityEventType]: { type: K; metadata: ActivityEventMap[K] } }[ActivityEventType];

/** An event as uploaded: numbered within its session and timed from the session's start. */
export interface ActivityEvent {
  clientEventId: string;
  sequenceNumber: number;
  eventType: ActivityEventType;
  occurredAt: string;
  clientElapsedMs: number;
  metadata: Record<string, string>;
}

export interface ActivitySession {
  sessionId: string;
  attemptId: string;
  clientSessionId: string;
  schemaVersion: number;
  serverTime: string;
  clientStartedAt: string;
  timelineAnchorAt: string | null;
  timeBasis: string | null;
  expiresAt: string;
  /** After this the exam service refuses uploads (`ACTIVITY_UPLOAD_WINDOW_CLOSED`). */
  uploadDeadlineAt: string;
}

export interface ActivityBatchResult {
  acceptedEventIds: string[];
  /** Sent before with identical content: already stored, nothing more to do. */
  duplicateEventIds: string[];
  serverTime: string;
}
