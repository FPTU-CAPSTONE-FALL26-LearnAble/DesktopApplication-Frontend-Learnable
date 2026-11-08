export type AttemptQuestionType = "Single" | "Multiple" | "Essay";
export type AttemptStatus = "Active" | "Submitted" | "Cancelled";
export interface AnswerOperation {
  operationId: string;
  baseRevision: number;
  revision: number;
  answer: { kind: "Single"; selectedOptionIds: string[] };
}
export interface AttemptAudio { url: string; expiresAt: string }
export interface AttemptQuestion {
  attemptQuestionId: string;
  questionType: AttemptQuestionType;
  position: number;
  content: string;
  maxWords: number | null;
  audio: AttemptAudio | null;
  options: { optionId: string; position: number; label: string; content: string; audio: AttemptAudio | null }[];
}
export interface AttemptAnswer {
  attemptQuestionId: string;
  answer: { kind: AttemptQuestionType; selectedOptionIds: string[] | null; text: string | null };
  revision: number;
  lastOperationId: string;
  serverSavedAt: string;
}
export interface AttemptReceipt {
  receiptId: string;
  attemptId: string;
  status: AttemptStatus;
  reason: "Student" | "Deadline";
  submittedAt: string;
  finalizedAt: string;
  deadlineAt: string;
  answerRevisions: { attemptQuestionId: string; revision: number }[];
  answerDigest: string;
  digestVersion: number;
}
/** Safe student snapshot, retained in memory without flattening answer recovery metadata. */
export interface AttemptSnapshot {
  attemptId: string;
  enrollmentId: string;
  examScheduleId: string;
  examPaperId: string;
  paperVersion: number;
  status: AttemptStatus;
  startedAt: string;
  deadlineAt: string;
  serverNow: string;
  remainingSeconds: number;
  durationMinutes: number;
  extraTimeMinutes: number;
  snapshotVersion: number;
  questions: AttemptQuestion[];
  answers: AttemptAnswer[];
  receipt: AttemptReceipt | null;
}
