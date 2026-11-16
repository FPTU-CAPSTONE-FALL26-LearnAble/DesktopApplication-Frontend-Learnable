import { StartExamRoute, useExamHandoff, retryProtectedEntry } from "@/features/exam-day";
import { ProtectedEntryPanel } from "../ProtectedEntryPanel";
import { PREFLIGHT_HEADING_ID } from "../PreflightPanel";

/** Brings the embedded rules review into view and moves focus to its heading, so it is read from the start. */
function goToReview() {
  const heading = document.getElementById(PREFLIGHT_HEADING_ID);
  heading?.scrollIntoView({ block: "start" });
  heading?.focus();
}

/** Exam entry with the exam-rules review in place when admission waits for it. */
export function ProtectedStartRoute() {
  const { enrollment } = useExamHandoff();
  const review = enrollment
    ? <ProtectedEntryPanel embedded examId={enrollment.scheduleId} scheduleId={enrollment.scheduleId} onEntry={result => retryProtectedEntry(result.preflightId)} />
    : undefined;
  return <StartExamRoute review={review} onReview={goToReview} />;
}
