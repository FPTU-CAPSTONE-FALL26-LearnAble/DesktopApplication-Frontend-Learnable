import { useCallback, useRef } from "react";
import { StartExamRoute, useExamHandoff, retryProtectedEntry } from "@/features/exam-day";
import { ProtectedEntryPanel } from "../ProtectedEntryPanel";
import { PREFLIGHT_HEADING_ID } from "../PreflightPanel";

/** Exam entry with the exam-rules review in place when admission waits for it. */
export function ProtectedStartRoute() {
  const { enrollment } = useExamHandoff();
  const entry = useRef<(() => void) | null>(null);
  /**
   * The screen's primary action. Once this computer is checked and ready it enters the exam (entering is the
   * consent). Until then it brings the rules into view and moves focus to them, so the check's progress or problem
   * is read next.
   */
  const enterOrShowRules = useCallback(() => {
    if (entry.current) { entry.current(); return; }
    const heading = document.getElementById(PREFLIGHT_HEADING_ID);
    heading?.scrollIntoView({ block: "start" });
    heading?.focus();
  }, []);
  const review = enrollment
    ? <ProtectedEntryPanel embedded entry={entry} examId={enrollment.scheduleId} scheduleId={enrollment.scheduleId} onEntry={result => retryProtectedEntry(result.preflightId)} />
    : undefined;
  return <StartExamRoute review={review} onReview={enterOrShowRules} />;
}
