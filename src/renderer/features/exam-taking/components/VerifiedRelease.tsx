import { useEffect, useState } from "react";
import type { Admission } from "@shared/contracts/lockdown";
import { requestEvidence } from "@/api/admission";
import { Button } from "@/shared/ui/primitives/button";

/** A local receipt prompts a read-only evidence lookup. Main verifies the signature and releases controls. */
export function VerifiedRelease({ admission }: { admission: Admission }) {
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<"checking" | "verified" | "unavailable">("checking");
  const { lockdownId, deviceChallenge, policyChallenge, examId, candidateId, policyId, policyVersion, attemptId } = admission;
  useEffect(() => {
    let live = true;
    async function verify() {
      const api = window.learnable?.lockdown;
      if (!api) throw new Error("Desktop bridge unavailable");
      const document = await requestEvidence("exam-submission-status",
        { lockdownId, deviceChallenge, policyChallenge, examId, candidateId, policyId, policyVersion, attemptId });
      if (!live) return;
      const result = await api.presentSubmission({ requestId: crypto.randomUUID(), lockdownId, document });
      if (!result.ok || result.state.reason !== "verified-submission") throw new Error("Submission evidence rejected");
      if (live) setPhase("verified");
    }
    void verify().catch(() => { if (live) setPhase("unavailable"); });
    return () => { live = false; };
  }, [attempt, lockdownId, deviceChallenge, policyChallenge, examId, candidateId, policyId, policyVersion, attemptId]);
  if (phase === "verified") return <p role="status">Signed submission verified. Exam restrictions released.</p>;
  if (phase === "checking") return <p role="status">Verifying signed submission…</p>;
  return <section aria-label="Protected submission">
    <p role="alert">Signed submission could not be verified for this lockdown. You can retry verification or use emergency recovery.</p>
    <Button onClick={() => { setPhase("checking"); setAttempt(value => value + 1); }}>Retry signed verification</Button>
  </section>;
}
