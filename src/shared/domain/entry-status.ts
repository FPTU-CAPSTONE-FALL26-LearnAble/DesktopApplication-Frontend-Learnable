export const KNOWN_ENTRY_STATES = [
  "NotCheckedIn",
  "Absent",
  "WaitingForOpen",
  "ReadyToStart",
  "InProgress",
  "Submitted",
  "CheckedOut",
  "Unavailable",
] as const;

export type KnownEntryState = typeof KNOWN_ENTRY_STATES[number];
export type EntryState = KnownEntryState | (string & {});

export function isKnownEntryState(state: string): state is KnownEntryState {
  return (KNOWN_ENTRY_STATES as readonly string[]).includes(state);
}

/** Server entry permission is separate from local devices and an attempt's identity. */
export interface EntryStatus {
  examScheduleId: string;
  enrollmentId: string;
  state: EntryState;
  canEnterWaitingRoom: boolean;
  canStartExam: boolean;
  scheduleStatus: "Draft" | "Published" | "Open" | "Closed" | "Cancelled";
  attendanceStatus: "NotCheckedIn" | "Present" | "Absent" | "CheckedOut";
  openedAt: string | null;
  attemptId: string | null;
  serverTime: string;
  messageCode: string;
  announcementText: string;
}

/** Both first entry and resumption still require local readiness and signed admission. */
export function permitsAdmission(status: EntryStatus): boolean {
  return status.attendanceStatus === "Present" && status.scheduleStatus === "Open"
    && ((status.state === "ReadyToStart" && status.canStartExam && status.canEnterWaitingRoom)
      || (status.state === "InProgress" && Boolean(status.attemptId)));
}

/** The exam service lets the student wait for opening: the state alone is not enough without its permission flag. */
export function permitsWaiting(status: EntryStatus): boolean {
  return status.state === "WaitingForOpen" && status.canEnterWaitingRoom;
}

/**
 * Checked in to a room that is not closed, yet the exam service refuses entry for now: the exam was opened before the
 * shift starts, the seat is unusable, or the opening is incomplete. The lecturer's page already shows the student as
 * present, so hiding the exam would leave both sides puzzled; an invigilator can fix it, or time will.
 */
export function isHeldEntry(status: EntryStatus): boolean {
  return status.state === "Unavailable" && status.attendanceStatus === "Present"
    && (status.scheduleStatus === "Published" || status.scheduleStatus === "Open");
}

/**
 * Absent, held (see `isHeldEntry`), or a state the desktop does not recognise: the student cannot enter, hears the
 * exam service's announcement and keeps polling until the state changes.
 */
export function isBlockedEntry(status: EntryStatus): boolean {
  return status.state === "Absent" || isHeldEntry(status) || !isKnownEntryState(status.state);
}

/**
 * Review of rules and readiness runs outside lockdown, so it only needs the student to be admitted to the schedule at
 * all (ADR 0006): the exam service's permission flags gate waiting and starting; attendance and opening are left to admission.
 */
export function permitsReview(status: EntryStatus): boolean {
  return permitsWaiting(status)
    || (status.state === "ReadyToStart" && status.canEnterWaitingRoom && status.canStartExam)
    || status.state === "InProgress";
}
