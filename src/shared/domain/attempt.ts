export type AttemptQuestionType = "Single" | "Multiple" | "Essay" | "Coding";
export type AttemptStatus = "Active" | "Submitted" | "Cancelled";
/**
 * The whole selection for the question. Single choice: zero or one option. Multiple response: any distinct subset of
 * the question's options. An empty selection clears the answer.
 */
export interface SelectionAnswer { kind: "Single" | "Multiple"; selectedOptionIds: string[] }
/** The whole program for a Coding question, in one of the runtimes the question allows. Runs use the saved answer. */
export interface CodingAnswer { kind: "Coding"; sourceCode: string; languageCode: string }
/** The whole essay, exactly as typed (no trimming). An empty text clears the answer. */
export interface EssayAnswer { kind: "Essay"; text: string }
export type AnswerPayload = SelectionAnswer | CodingAnswer | EssayAnswer;
export interface AnswerOperation<Answer extends AnswerPayload = AnswerPayload> {
  operationId: string;
  baseRevision: number;
  revision: number;
  answer: Answer;
}
export interface SubmissionRequest<Answer extends AnswerPayload = AnswerPayload> {
  operationId: string;
  finalAnswers: (AnswerOperation<Answer> & { attemptQuestionId: string })[];
}
export interface SubmissionResult {
  receipt: AttemptReceipt;
  finalAnswerResults: { operationId: string; outcome: "Accepted" | "AlreadyAccepted" | "NotApplied"; acceptedRevision: number | null; reason: string | null }[];
  serverNow: string;
}
export interface AttemptAudio { url: string; expiresAt: string }
/** Shared exam scenario/context (e.g. an SWR case study) that applies across questions. */
export interface AttemptScenario {
  content: string | null;
  instructions: string | null;
  preserveQuestionOrder: boolean;
  audio: AttemptAudio | null;
}
export interface AttemptImage {
  imageId: string;
  description: string;
  displayOrder: number;
  width: number;
  height: number;
  contentType: string;
  url: string;
  expiresAt: string;
}
/** A Coding question's statement parts and limits. Only the public tests are sent, as examples. */
export interface AttemptCodingQuestion {
  /** The runtime the editor starts in: one of `starterCodes`' keys. */
  languageCode: string;
  starterCode: string;
  /** Every runtime the question allows, with its starter code. */
  starterCodes: Record<string, string>;
  inputDescription: string;
  outputDescription: string;
  constraints: string;
  cpuSeconds: number;
  wallSeconds: number;
  memoryKb: number;
  examples: { input: string; expectedOutput: string }[];
}
export interface AttemptQuestion {
  attemptQuestionId: string;
  questionType: AttemptQuestionType;
  position: number;
  content: string;
  maxWords: number | null;
  audio: AttemptAudio | null;
  options: { optionId: string; position: number; label: string; content: string; audio: AttemptAudio | null }[];
  images?: AttemptImage[] | null;
  /** Essay only: "Text" or "PlantUml". Null for every other question type. */
  answerFormat?: "Text" | "PlantUml" | null;
  /** Coding questions only; absent otherwise. */
  coding?: AttemptCodingQuestion;
}
export interface AttemptAnswer {
  attemptQuestionId: string;
  /** `sourceCode` and `languageCode` are sent for a Coding answer only. */
  answer: { kind: AttemptQuestionType; selectedOptionIds: string[] | null; text: string | null; sourceCode?: string; languageCode?: string };
  revision: number;
  lastOperationId: string;
  serverSavedAt: string;
}
export interface AttemptReceipt {
  receiptId: string;
  attemptId: string;
  status: "Submitted";
  reason: "Student" | "Deadline";
  submittedAt: string;
  finalizedAt: string;
  deadlineAt: string;
  answerRevisions: { attemptQuestionId: string; revision: number }[];
  answerDigest: string;
  digestVersion: 1;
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
  scenario?: AttemptScenario | null;
}

/** Why a submission stopped. Screens word it from the string catalog (`examPlayer.submissionErrors`). */
export type SubmissionError =
  | "pending" | "storage-unrecoverable" | "accepted-receipt-not-saved" | "finalized-receipt-not-saved"
  | "recovery-not-recorded" | "answers-need-recovery" | "submission-not-recorded" | "sign-in-required" | "unconfirmed";
