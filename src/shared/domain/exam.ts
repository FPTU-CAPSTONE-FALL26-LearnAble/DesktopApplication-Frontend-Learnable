import type { AttemptSnapshot } from "./attempt";
/** The player's view of an attempt. */
export interface PlayerAttempt {
  attempt?: AttemptSnapshot;
  attemptId: string;
  examName: string;
  durationMinutes: number;
  endsAt: string;
  serverTime?: string;
  /** Provisional recovery extension; absence means server status is unknown. */
  submission?: { status: "in_progress" } | { status: "submitted"; submittedAt: string };
}
export interface ExamOption {
  id: string;
  letter: string;
  text: string;
}
export interface ExamQuestion {
  id: string;
  /** Legacy payloads omit the discriminator and are single choice. A live attempt may also hold multiple-response questions. */
  kind?: "single" | "multiple";
  stem: string;
  stemLang?: string;
  options: ExamOption[];
}
