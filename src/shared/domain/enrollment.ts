export const enrollmentStatusValues = [
  "notCheckedIn",
  "checkedIn",
  "devicesChecked",
  "inProgress",
  "submitted",
  "checkedOut",
  "cancelled",
] as const;
export type EnrollmentStatusValue = (typeof enrollmentStatusValues)[number];
export interface Enrollment {
  scheduleId?: never;
  enrollmentId: string;
  examName: string;
  subjectCode: string;
  subjectName: string;
  shiftStart: string;
  shiftEnd: string;
  checkInOpensAt: string;
  room: string;
  seat: string;
  durationMinutes: number;
  status: EnrollmentStatusValue;
}

/** Schedule discovery does not expose enrollment or attempt identity. */
export interface ExamSchedule extends Omit<Enrollment, "enrollmentId" | "scheduleId" | "durationMinutes" | "status"> {
  scheduleId: string;
  enrollmentId: null;
  durationMinutes: number | null;
  status: null;
  scheduleStatus: "Published" | "Open" | "Closed";
}
export type ExamChoice = Enrollment | ExamSchedule;
export function examChoiceId(exam: ExamChoice): string {
  return exam.scheduleId ?? exam.enrollmentId;
}
export interface EnrollmentStatus {
  status: EnrollmentStatusValue;
  examOpen: boolean;
  shiftEnded: boolean;
  serverTime: string;
  sessionId?: string;
}
