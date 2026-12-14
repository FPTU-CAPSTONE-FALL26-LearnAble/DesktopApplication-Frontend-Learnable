import { useState } from "react";
import type { Admission } from "@shared/contracts/lockdown";
import type { AttemptReceipt, AttemptSnapshot } from "@shared/domain/attempt";
import { SubmissionReceipt, type BackendSubmissionState } from "@/features/exam-taking";
import { CheckOutPanel } from "@/features/exam-day";

type Lockdown = "none" | "verifies" | "fails";

const snapshot = {
  questions: [3, 5, 7].map(position => ({ attemptQuestionId: `q${position}`, position })),
} as unknown as AttemptSnapshot;

const admission = { lockdownId: "demo-lockdown", attemptId: "demo-attempt" } as Admission;

const receipt = { receiptId: "rcpt_7f3a9c21-4b8e-4d1a-9f02-6c5e8b1d3a70", submittedAt: "2026-11-30T07:42:15.000Z" } as AttemptReceipt;

const summary = {
  studentName: "Nguyen Minh Anh",
  studentCode: "SE182345",
  examName: "CSD201 Final Exam",
  subjectCode: "CSD201",
  room: "AL-R302",
  seat: "A12",
};

function submission(pending: boolean, outcomes: boolean): BackendSubmissionState {
  const results = outcomes ? [
    { operationId: "op1", questionId: "q3", outcome: "Accepted" as const },
    { operationId: "op2", questionId: "q5", outcome: "AlreadyAccepted" as const },
    { operationId: "op3", questionId: "q7", outcome: "NotApplied" as const },
  ].map(r => ({ ...r, acceptedRevision: null, reason: null })) : [];
  return {
    phase: "submitted", receipt, outcomes: results, error: null,
    result: pending ? null : { receipt, finalAnswerResults: results, serverNow: receipt.submittedAt },
  };
}

/**
 * Demo — the page after a submission, with fake data. The toolbar (demo only) switches the lockdown check, a storage
 * failure, an unconfirmed result, the per-question outcomes and the lecturer's check-out. The lockdown check is a stand-in that answers after 1.5 s.
 */
export function SubmissionReceiptDemoRoute() {
  const [lockdown, setLockdown] = useState<Lockdown>("none");
  const [storageError, setStorageError] = useState(false);
  const [pending, setPending] = useState(false);
  const [outcomes, setOutcomes] = useState(true);
  const [checkedOut, setCheckedOut] = useState(false);
  const [run, setRun] = useState(0);

  const verify = () => new Promise<void>((resolve, reject) =>
    setTimeout(() => lockdown === "verifies" ? resolve() : reject(new Error("Demo: not verified")), 1500));

  return <>
    <div className="flex flex-wrap items-center gap-4 border-b border-dashed border-border bg-secondary px-6 py-3 text-sm">
      <strong>Demo</strong>
      <label className="flex items-center gap-2">Lockdown
        <select value={lockdown} onChange={e => { setLockdown(e.target.value as Lockdown); setRun(v => v + 1); }}>
          <option value="none">None</option>
          <option value="verifies">Verifies</option>
          <option value="fails">Fails</option>
        </select>
      </label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={storageError} onChange={e => setStorageError(e.target.checked)} />Storage error</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={pending} onChange={e => setPending(e.target.checked)} />Result not confirmed</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={outcomes} onChange={e => setOutcomes(e.target.checked)} />Pending answers</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={checkedOut} onChange={e => setCheckedOut(e.target.checked)} />Checked out</label>
      <button type="button" className="underline" onClick={() => setRun(v => v + 1)}>Replay</button>
    </div>
    <SubmissionReceipt key={`${lockdown}-${run}`} admission={lockdown === "none" ? undefined : admission} verify={verify} snapshot={snapshot}
      submission={submission(pending, outcomes)} summary={summary} storageError={storageError} onRetryStorage={() => setStorageError(false)}
      afterSubmission={<CheckOutPanel checkedOut={checkedOut} onSignOut={() => setCheckedOut(false)} />} />
  </>;
}
