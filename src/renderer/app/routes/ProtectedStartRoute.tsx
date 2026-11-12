import { StartExamRoute, useExamHandoff, retryProtectedEntry } from "@/features/exam-day";
import { ProtectedEntryPanel } from "../ProtectedEntryPanel";
import { developmentIssuer } from "@/api/admission";

export function ProtectedStartRoute() {
  const { enrollment, step } = useExamHandoff();
  return <><StartExamRoute />{developmentIssuer && step === "startError" && <p className="mx-auto max-w-4xl px-6 text-lg">Development issuer: scheduled mock exams have no signed backend admission yet. <a className="underline" href="#/preflight">Open the signed demo exam</a> to run the restricted flow.</p>}{(enrollment?.scheduleId || enrollment?.enrollmentId) && step === "startError" && <ProtectedEntryPanel examId={enrollment.enrollmentId ?? enrollment.scheduleId!} scheduleId={enrollment.scheduleId ?? undefined} onEntry={result => retryProtectedEntry(result.preflightId)} />}</>;
}
