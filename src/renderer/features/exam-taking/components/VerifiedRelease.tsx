import { useEffect, useState, type ReactNode } from "react";
import type { Admission } from "@shared/contracts/lockdown";
import { verifyProtectedSubmission } from "@/api/admission";
import { Button } from "@/shared/ui/primitives/button";

/** A local receipt prompts main to verify the outcome (a signed fixture receipt, or the receipt main fetched itself for a schedule) and release controls. */
export function VerifiedRelease({ admission, demoSession = false, children }: { admission: Admission; demoSession?: boolean; children?: ReactNode }) {
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<"checking" | "verified" | "unavailable">("checking");
  const { lockdownId, deviceChallenge, policyChallenge, examId, candidateId, policyId, policyVersion, attemptId } = admission;
  useEffect(() => {
    const controller = new AbortController();
    void verifyProtectedSubmission(admission, controller.signal, demoSession).then(
      () => { if (!controller.signal.aborted) setPhase("verified"); },
      () => { if (!controller.signal.aborted) setPhase("unavailable"); },
    );
    return () => controller.abort();
  }, [attempt, demoSession, lockdownId, deviceChallenge, policyChallenge, examId, candidateId, policyId, policyVersion, attemptId]);
  // A schedule's receipt is not signed; its authority is the app's own authenticated read, so the copy must not claim a signature.
  const word = admission.schemaVersion === 2 ? "Submission receipt" : "Signed submission";
  if (phase === "verified") return <><p role="status">{word} verified. Exam restrictions released.</p>{children}</>;
  if (phase === "checking") return <p role="status">Verifying {word.toLowerCase()}…</p>;
  return <section aria-label="Protected submission">
    <p role="alert" className="max-w-prose">{word} could not be verified for this lockdown. You can retry verification or use emergency recovery.</p>
    <Button size="xl" onClick={() => { setPhase("checking"); setAttempt(value => value + 1); }}>{admission.schemaVersion === 2 ? "Retry verification" : "Retry signed verification"}</Button>
  </section>;
}
