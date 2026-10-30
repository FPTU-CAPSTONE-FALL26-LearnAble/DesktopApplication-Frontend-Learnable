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
export interface EnrollmentStatus {
  status: EnrollmentStatusValue;
  examOpen: boolean;
  shiftEnded: boolean;
  serverTime: string;
  sessionId?: string;
}
