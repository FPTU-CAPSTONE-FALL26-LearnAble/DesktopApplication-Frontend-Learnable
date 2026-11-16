/**
 * Admission needs the student to review the exam rules first: main admits only after a fresh pre-flight review
 * (ADR 0006). This is the normal first step into a protected exam, not a connection failure.
 */
export class EntryReviewRequired extends Error {
  constructor() { super("Review and acknowledge the exam rules before entry"); this.name = "EntryReviewRequired"; }
}
