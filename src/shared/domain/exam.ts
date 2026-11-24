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
  /**
   * Legacy payloads omit the discriminator and are single choice. A live attempt may also hold multiple-response and
   * C Coding and Essay questions.
   */
  kind?: "single" | "multiple" | "coding" | "essay";
  /** For a Coding question, its whole statement as limited Markdown. */
  stem: string;
  stemLang?: string;
  /** None for a Coding question. */
  options: ExamOption[];
  /** Coding questions only: the public examples and the starter program. */
  coding?: { samples: { input: string; output: string }[]; starterCode?: string };
  /** Essay questions only: plain text or PlantUML source, and the advisory word limit (never set for PlantUML). */
  essay?: { format: "Text" | "PlantUml"; maxWords: number | null };
}
