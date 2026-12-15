import { Fragment, useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { Admission } from "@shared/contracts/lockdown";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { Button } from "@/shared/ui/primitives/button";
import { cn } from "@/shared/ui/cn";
import type { BackendSubmissionState } from "../submission/openBackendSubmission";
import { VerifiedRelease } from "./VerifiedRelease";
import { examPlayer } from "@/strings";
import { SUMMARY_LINE, receiptSummary } from "./screenSummary";
import { useSummaryKey } from "./useScreenKeys";

/** Marks a line Ctrl+5 reads on the receipt (see receiptSummary). */
const summaryLine = { [SUMMARY_LINE]: "" };

const t = examPlayer.receipt;

type Receipt = { receiptId: string; submittedAt: string };
type VerifyRelease = ComponentProps<typeof VerifiedRelease>["verify"];
type Outcome = BackendSubmissionState["outcomes"][number]["outcome"];

export interface SubmissionSummary {
  studentName?: string;
  studentCode?: string;
  examName?: string;
  subjectCode?: string;
  room?: string;
  seat?: string;
}

const UNKNOWN = "Unknown";
function visible(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed !== UNKNOWN ? trimmed : undefined;
}

/** SRS §5.2: dd/MM/yyyy, 24-hour, Vietnam time whatever the room machine's zone. A value that is not a date is shown as sent. */
// dd/MM/yyyy, HH:mm:ss in both interface languages (SRS §5.2); "vi-VN" would put the time first.
const receiptTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
});
function formatSubmittedAt(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : receiptTime.format(date);
}

export function ReceiptDetails({ receipt, summary }: { receipt: Receipt | null | undefined; summary?: SubmissionSummary }) {
  const candidates: Array<{ label: string; value: string | undefined; mono?: boolean }> = [
    { label: t.student, value: visible(summary?.studentName) },
    { label: t.studentCode, value: visible(summary?.studentCode), mono: true },
    { label: t.exam, value: visible(summary?.examName) },
    { label: t.subject, value: visible(summary?.subjectCode), mono: true },
    { label: t.room, value: visible(summary?.room), mono: true },
    { label: t.seat, value: visible(summary?.seat), mono: true },
  ];
  const rows = candidates.filter((row): row is { label: string; value: string; mono?: boolean } => Boolean(row.value));
  if (!receipt && rows.length === 0) return null;
  return <dl aria-label={t.detailsLabel}
    className="m-0 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 rounded-lg border border-border bg-card px-5 py-4 text-base">
    {rows.map(row => <Fragment key={row.label}>
      <dt className="font-semibold text-muted-foreground">{row.label}</dt>
      <dd className={cn("m-0 break-words", row.mono && "font-mono")}>{row.value}</dd>
    </Fragment>)}
    {receipt ? <>
      <dt className="font-semibold text-muted-foreground">{t.submittedAt}</dt>
      <dd className="m-0 tabular-nums"><time dateTime={receipt.submittedAt}>{formatSubmittedAt(receipt.submittedAt)}</time></dd>
    </> : null}
  </dl>;
}

/** Under a lockdown, the receipt is shown once main has verified it and released the restrictions. */
export function ReleaseAfterReceipt({ admission, verify, children }: { admission?: Admission; verify?: VerifyRelease; children: ReactNode }) {
  return admission ? <VerifiedRelease key={admission.lockdownId} admission={admission} verify={verify}>{children}</VerifiedRelease> : <>{children}</>;
}

/**
 * The page after a submission: a heading that takes focus, so a screen reader lands on the result rather than on
 * the player that just closed, then the submission summary behind the lockdown release. Ctrl+5 says that the exam is
 * submitted, any problem to act on, the release check, and the next step (`children`).
 */
export function SubmittedScreen({ admission, verify, receipt, summary, notices, children, next }: {
  admission?: Admission;
  verify?: VerifyRelease;
  receipt: Receipt | null | undefined;
  summary?: SubmissionSummary;
  /** Shown whatever the release check says: local storage problems the student can act on now. */
  notices?: ReactNode;
  children?: ReactNode;
  /** What the student does next (the room's check-out), shown last once released; Ctrl+5 reads it. */
  next?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const main = useRef<HTMLElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  useSummaryKey({ enabled: true, summary: () => main.current ? receiptSummary(main.current) : "" });
  return <main ref={main} id="main" aria-label={t.label} className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-10">
    <header className="flex items-start gap-4">
      <CircleCheck aria-hidden className="mt-1 size-10 shrink-0 text-[var(--success-border)]" />
      <div className="space-y-1">
        <h1 ref={heading} tabIndex={-1} className="m-0 text-3xl/snug font-semibold outline-none">{t.title}</h1>
        <p role="status" className="m-0 text-lg text-muted-foreground">{t.confirmed}</p>
      </div>
    </header>
    {notices}
    <ReleaseAfterReceipt admission={admission} verify={verify}>
      <div className="flex flex-col gap-6">
        <ReceiptDetails receipt={receipt} summary={summary} />
        {children}
        {next ? <div {...summaryLine}>{next}</div> : null}
      </div>
    </ReleaseAfterReceipt>
  </main>;
}

const outcomeTone: Record<Outcome, { icon: ReactNode; className: string }> = {
  Accepted: { icon: <CircleCheck />, className: "" },
  AlreadyAccepted: { icon: <CircleCheck />, className: "" },
  NotApplied: { icon: <TriangleAlert />, className: "bg-warning text-warning-foreground font-semibold" },
};

/** The confirmed submission, with what happened to each answer that was still pending. */
export function SubmissionReceipt({ admission, verify, snapshot, submission, summary, storageError, onRetryStorage, afterSubmission }: {
  admission?: Admission;
  /** What the student does next (the room's check-out); shown last, once the receipt is released. */
  afterSubmission?: ReactNode;
  verify?: VerifyRelease;
  snapshot: AttemptSnapshot;
  submission: BackendSubmissionState;
  summary?: SubmissionSummary;
  storageError: boolean;
  onRetryStorage: () => void;
}) {
  const position = (questionId: string) => snapshot.questions.find(q => q.attemptQuestionId === questionId)?.position;
  const notices = <>
    {storageError ? <div role="alert"
      className="flex flex-wrap items-center gap-4 rounded-lg bg-[color-mix(in_srgb,var(--destructive)_10%,var(--background))] px-5 py-4 text-base font-semibold text-destructive">
      <CircleAlert aria-hidden className="size-5 shrink-0" />
      <p {...summaryLine} className="m-0 flex-1 basis-60">{t.storageFailed}</p>
      <Button size="xl" onClick={onRetryStorage}>{t.retryStorage}</Button>
    </div> : null}
    {!submission.result ? <div className="flex items-center gap-3 rounded-lg bg-info px-5 py-4 text-base text-info-foreground">
      <Info aria-hidden className="size-5 shrink-0" />
      <p {...summaryLine} className="m-0">{t.pendingRetained}</p>
    </div> : null}
  </>;
  const outcomes = submission.outcomes;
  return <SubmittedScreen admission={admission} verify={verify} receipt={submission.receipt} summary={summary} notices={notices}
    next={afterSubmission}>
    {outcomes.length ? <section aria-labelledby="receipt-outcomes" className="space-y-3">
      <h2 id="receipt-outcomes" className="m-0 text-xl font-semibold">{t.outcomesHeading}</h2>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {outcomes.map(result => {
          const tone = outcomeTone[result.outcome];
          return <li key={result.operationId} className={cn("flex items-start gap-3 rounded-md px-4 py-3 text-base", tone.className)}>
            <span aria-hidden className="mt-0.5 flex shrink-0 [&_svg]:size-5">{tone.icon}</span>
            {/* Only an answer that did not reach the server is a problem Ctrl+5 repeats. */}
            <span {...(result.outcome === "NotApplied" ? summaryLine : {})}>{t.outcome(position(result.questionId), result.outcome)}</span>
          </li>;
        })}
      </ul>
    </section> : null}
  </SubmittedScreen>;
}
