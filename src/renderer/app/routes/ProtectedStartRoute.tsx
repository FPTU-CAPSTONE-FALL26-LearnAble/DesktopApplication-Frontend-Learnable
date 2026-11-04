import { StartExamRoute, useExamHandoff, retryProtectedEntry } from "@/features/exam-day";
import { ProtectedEntryPanel } from "../ProtectedEntryPanel";

export function ProtectedStartRoute() {
  const { enrollment, step } = useExamHandoff();
  return <><StartExamRoute />{enrollment && step === "startError" && <ProtectedEntryPanel examId={enrollment.enrollmentId} onEntry={result => retryProtectedEntry(result.preflightId)} />}</>;
}
