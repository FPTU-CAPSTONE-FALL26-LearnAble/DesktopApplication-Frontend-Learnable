import type { ExamSession } from "@shared/domain/exam";

// Provisional backend recovery contract. Persist mock receipts across browser reloads.
const key = (sessionId: string) => `learnable.mock.submission:${sessionId}`;
export function mockSubmissionStatus(sessionId: string): NonNullable<ExamSession["submission"]> {
  const submittedAt = localStorage.getItem(key(sessionId));
  return submittedAt ? { status: "submitted", submittedAt } : { status: "in_progress" };
}
export function mockSubmit(sessionId: string) {
  const current = mockSubmissionStatus(sessionId);
  const submittedAt = current.status === "submitted" ? current.submittedAt : new Date().toISOString();
  localStorage.setItem(key(sessionId), submittedAt);
  return { submittedAt };
}
