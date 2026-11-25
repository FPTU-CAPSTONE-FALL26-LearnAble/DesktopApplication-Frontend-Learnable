import { useEffect, useState, type ReactNode } from "react";
import type { Admission } from "@shared/contracts/lockdown";
import { verifyProtectedSubmission } from "@/api/admission";
import { Button } from "@/shared/ui/primitives/button";

/** A local receipt prompts main to verify the outcome (the receipt main fetched itself for the schedule) and release controls. */
export function VerifiedRelease({ admission, children }: { admission: Admission; children?: ReactNode }) {
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<"checking" | "verified" | "unavailable">("checking");
  const { lockdownId, attemptId } = admission;
  useEffect(() => {
    const controller = new AbortController();
    void verifyProtectedSubmission(admission, controller.signal).then(
      () => { if (!controller.signal.aborted) setPhase("verified"); },
      () => { if (!controller.signal.aborted) setPhase("unavailable"); },
    );
    return () => controller.abort();
  }, [attempt, lockdownId, attemptId]);
  // A schedule's receipt is not signed; its authority is the app's own authenticated read, so the copy must not claim a signature.
  if (phase === "verified") return <><p role="status">Submission receipt verified. Exam restrictions released.</p>{children}</>;
  if (phase === "checking") return <p role="status">Verifying submission receipt…</p>;
  return <section aria-label="Protected submission">
    <p role="alert" className="max-w-prose">Submission receipt could not be verified for this lockdown. You can retry verification or use emergency recovery.</p>
    <Button size="xl" onClick={() => { setPhase("checking"); setAttempt(value => value + 1); }}>Retry verification</Button>
  </section>;
}
