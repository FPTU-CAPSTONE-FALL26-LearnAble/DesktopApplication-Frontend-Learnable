import type { AttemptSnapshot } from "./attempt";
export interface ExamSession {
  attempt?: AttemptSnapshot;
  sessionId: string;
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
  /** Legacy payloads omit the discriminator; only single choice is supported live. */
  kind?: "single";
  stem: string;
  stemLang?: string;
  options: ExamOption[];
}
