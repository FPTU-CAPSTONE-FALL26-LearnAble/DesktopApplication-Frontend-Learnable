/** An exam schedule the student is registered on, as discovery reports it. Discovery exposes no enrollment or attempt identity. */
export interface ExamSchedule {
  scheduleId: string;
  examName: string;
  subjectCode: string;
  subjectName: string;
  shiftStart: string;
  shiftEnd: string;
  checkInOpensAt: string;
  room: string;
  seat: string;
  durationMinutes: number | null;
  scheduleStatus: "Draft" | "Published" | "Open" | "Closed" | "Cancelled";
}
/** The desktop's only way into an attempt is an exam schedule. */
export type ExamChoice = ExamSchedule;
export function examChoiceId(exam: ExamChoice): string {
  return exam.scheduleId;
}
