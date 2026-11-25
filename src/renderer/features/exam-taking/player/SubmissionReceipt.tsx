import type { ReactNode } from "react";
import type { Admission } from "@shared/contracts/lockdown";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { Button } from "@/shared/ui/primitives/button";
import type { BackendSubmissionState } from "../submission/openBackendSubmission";
import { VerifiedRelease } from "./VerifiedRelease";

type Receipt = { receiptId: string; submittedAt: string };
type Outcome = BackendSubmissionState["outcomes"][number];

export function ReceiptDetails({ receipt }: { receipt: Receipt | null | undefined }) {
  return <dl><dt>Receipt</dt><dd>{receipt?.receiptId}</dd><dt>Submitted at</dt><dd>{receipt?.submittedAt}</dd></dl>;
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
    <section aria-label="Submission receipt" className="space-y-4 p-6">
      <p role="status">Submission confirmed. Editing is closed.</p>
      {storageError ? <>
        <p role="alert">Local answer storage failed. Retry storage to retain your unapplied selections.</p>
        <Button onClick={onRetryStorage}>Retry storage</Button>
      </> : null}
      {!submission.result ? <p>Pending local selections are retained separately and are not confirmed as accepted.</p> : null}
      <ReceiptDetails receipt={submission.receipt} />
      {submission.outcomes.map(result => <p key={result.operationId}>
        Question {position(result.questionId)}: {outcomeText(result.outcome)}
      </p>)}
    </section>
  </ReleaseAfterReceipt>;
}

function outcomeText(outcome: Outcome["outcome"]) {
  if (outcome === "NotApplied") return "Not applied. Your local answer is retained. Contact your examiner.";
  if (outcome === "AlreadyAccepted") return "Already accepted by the server.";
  return "Accepted by the server.";
}
