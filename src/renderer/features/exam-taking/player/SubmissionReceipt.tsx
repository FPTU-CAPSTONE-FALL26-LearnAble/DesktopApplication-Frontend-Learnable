import type { ReactNode } from "react";
import type { Admission } from "@shared/contracts/lockdown";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { Button } from "@/shared/ui/primitives/button";
import type { BackendSubmissionState } from "../submission/openBackendSubmission";
import { VerifiedRelease } from "./VerifiedRelease";
import { examPlayer } from "@/strings";

const t = examPlayer.receipt;

type Receipt = { receiptId: string; submittedAt: string };

export function ReceiptDetails({ receipt }: { receipt: Receipt | null | undefined }) {
  return <dl><dt>{t.receiptId}</dt><dd>{receipt?.receiptId}</dd><dt>{t.submittedAt}</dt><dd>{receipt?.submittedAt}</dd></dl>;
}

/** Under a lockdown, the receipt is shown once main has verified it and released the restrictions. */
export function ReleaseAfterReceipt({ admission, children }: { admission?: Admission; children: ReactNode }) {
  return admission ? <VerifiedRelease key={admission.lockdownId} admission={admission}>{children}</VerifiedRelease> : <>{children}</>;
}

/** The confirmed submission, with what happened to each answer that was still pending. */
export function SubmissionReceipt({ admission, snapshot, submission, storageError, onRetryStorage }: {
  admission?: Admission;
  snapshot: AttemptSnapshot;
  submission: BackendSubmissionState;
  storageError: boolean;
  onRetryStorage: () => void;
}) {
  const position = (questionId: string) => snapshot.questions.find(q => q.attemptQuestionId === questionId)?.position;
  return <ReleaseAfterReceipt admission={admission}>
    <section aria-label={t.label} className="space-y-4 p-6">
      <p role="status">{t.confirmed}</p>
      {storageError ? <>
        <p role="alert">{t.storageFailed}</p>
        <Button onClick={onRetryStorage}>{t.retryStorage}</Button>
      </> : null}
      {!submission.result ? <p>{t.pendingRetained}</p> : null}
      <ReceiptDetails receipt={submission.receipt} />
      {submission.outcomes.map(result => <p key={result.operationId}>{t.outcome(position(result.questionId), result.outcome)}</p>)}
    </section>
  </ReleaseAfterReceipt>;
}
