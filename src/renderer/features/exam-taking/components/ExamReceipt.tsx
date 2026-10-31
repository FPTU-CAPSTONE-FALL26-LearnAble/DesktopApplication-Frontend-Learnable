import { useEffect, useRef, useState } from "react";
import { Button } from "@/shared/ui/primitives/button";
import type { SubmissionReceipt } from "../persistence/attemptStorage";
import { vi } from "@/shared/strings/vi";

export function ExamReceipt({ title, receipt, onExit }: { title: string; receipt: SubmissionReceipt; onExit?: () => Promise<void> }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [exiting, setExiting] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => { heading.current?.focus(); }, []);
  return <main id="main" className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-4 p-6">
    <h1 ref={heading} tabIndex={-1} className="text-3xl/snug font-medium">{vi.announce.examSubmitted}</h1>
    <p>{title}</p>
    <p>Submitted at <time dateTime={receipt.submittedAt}>{new Date(receipt.submittedAt).toLocaleString()}</time></p>
    {error ? <p role="alert">Unable to sign out. Your submission is saved. Please try again.</p> : null}
    {onExit ? <Button size="xl" disabled={exiting} onClick={() => {
      setExiting(true); setError(false);
      void onExit().catch(() => setError(true)).finally(() => setExiting(false));
    }}>Sign out</Button> : null}
  </main>;
}
