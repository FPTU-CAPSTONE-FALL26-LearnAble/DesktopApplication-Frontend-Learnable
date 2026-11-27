import { useEffect, useState, type ReactNode } from "react";
import type { Admission } from "@shared/contracts/lockdown";
import { verifyProtectedSubmission } from "@/api/admission";
import { Button } from "@/shared/ui/primitives/button";
import { examPlayer } from "@/strings";

const t = examPlayer.verification;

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
  if (phase === "verified") return <><p role="status">{t.verified}</p>{children}</>;
  if (phase === "checking") return <p role="status">{t.checking}</p>;
  return <section aria-label={t.label}>
    <p role="alert" className="max-w-prose">{t.failed}</p>
    <Button size="xl" onClick={() => { setPhase("checking"); setAttempt(value => value + 1); }}>{t.retry}</Button>
  </section>;
}
