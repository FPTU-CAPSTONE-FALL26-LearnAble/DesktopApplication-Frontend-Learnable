import { useEffect, useState, type ReactNode } from "react";
import type { Admission } from "@shared/contracts/lockdown";
import { verifyProtectedSubmission } from "@/api/admission";
import { Button } from "@/shared/ui/primitives/button";

/** A local receipt prompts a read-only evidence lookup. Main verifies the signature and releases controls. */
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
  if (phase === "verified") return <><p role="status">Signed submission verified. Exam restrictions released.</p>{children}</>;
  if (phase === "checking") return <p role="status">Verifying signed submission…</p>;
  return <section aria-label="Protected submission">
    <p role="alert" className="max-w-prose">Signed submission could not be verified for this lockdown. You can retry verification or use emergency recovery.</p>
    <Button size="xl" onClick={() => { setPhase("checking"); setAttempt(value => value + 1); }}>Retry signed verification</Button>
  </section>;
}
