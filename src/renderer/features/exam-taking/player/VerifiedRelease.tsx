import { useEffect, useRef, useState, type ReactNode } from "react";
import { CircleAlert, LoaderCircle, LockOpen } from "lucide-react";
import type { Admission } from "@shared/contracts/lockdown";
import { verifyProtectedSubmission } from "@/api/admission";
import { Button } from "@/shared/ui/primitives/button";
import { examPlayer } from "@/strings";
import { SUMMARY_LINE } from "./screenSummary";

/** Ctrl+5 on the receipt says where the release check stands. */
const summaryLine = { [SUMMARY_LINE]: "" };

const t = examPlayer.verification;
const band = "flex items-center gap-3 rounded-lg px-5 py-4 text-base";

/** A local receipt prompts main to verify the outcome (the receipt main fetched itself for the schedule) and release controls. */
export function VerifiedRelease({ admission, children, verify = verifyProtectedSubmission }: {
  admission: Admission;
  children?: ReactNode;
  /** Asks main to verify the receipt and release the restrictions. A dev demo passes a stand-in. */
  verify?: (admission: Admission, signal: AbortSignal) => Promise<void>;
}) {
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<"checking" | "verified" | "unavailable">("checking");
  const { lockdownId, attemptId } = admission;
  useEffect(() => {
    const controller = new AbortController();
    void verify(admission, controller.signal).then(
      () => { if (!controller.signal.aborted) setPhase("verified"); },
      () => { if (!controller.signal.aborted) setPhase("unavailable"); },
    );
    return () => controller.abort();
  }, [attempt, lockdownId, attemptId]);
  // A retry unmounts its own button: keep focus on the outcome instead of dropping it to the page.
  const outcome = useRef<HTMLDivElement>(null);
  useEffect(() => { if (attempt > 0) outcome.current?.focus(); }, [attempt, phase]);
  if (phase === "verified") return <>
    <div ref={outcome} tabIndex={-1} className={`${band} bg-success text-success-foreground outline-none`}>
      <LockOpen aria-hidden className="size-5 shrink-0" />
      <p {...summaryLine} role="status" className="m-0">{t.verified}</p>
    </div>
    {children}
  </>;
  if (phase === "checking") return <div ref={outcome} tabIndex={-1} className={`${band} bg-secondary outline-none`}>
    <LoaderCircle aria-hidden className="size-5 shrink-0 motion-safe:animate-spin" />
    <p {...summaryLine} role="status" className="m-0">{t.checking}</p>
  </div>;
  return <section ref={outcome} tabIndex={-1} aria-label={t.label}
    className="flex flex-col items-start gap-4 rounded-lg outline-none bg-[color-mix(in_srgb,var(--destructive)_10%,var(--background))] px-5 py-4 text-destructive">
    <div className="flex items-start gap-3">
      <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
      <p {...summaryLine} role="alert" className="m-0 max-w-prose text-base font-semibold">{t.failed}</p>
    </div>
    <Button size="xl" onClick={() => { setPhase("checking"); setAttempt(value => value + 1); }}>{t.retry}</Button>
  </section>;
}
