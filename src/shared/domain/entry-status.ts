/** Server entry permission is separate from local devices and an attempt's identity. */
export interface EntryStatus {
  examScheduleId: string;
  enrollmentId: string;
  state: "NotCheckedIn" | "WaitingForOpen" | "ReadyToStart" | "InProgress" | "Submitted" | "CheckedOut" | "Unavailable";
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

/** Review of rules and readiness runs outside lockdown, so it only needs the student to be admitted to the schedule at all. */
export function permitsReview(status: EntryStatus): boolean {
  return status.state === "WaitingForOpen" || status.state === "ReadyToStart" || status.state === "InProgress";
}
