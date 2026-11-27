import type { AttemptAnswersState } from "../answers/openAttemptAnswers";
import type { BackendSubmissionState } from "../submission/openBackendSubmission";
import { examPlayer } from "@/strings";

/** Everything that decides whether the student may answer or submit, and what stops them. */
export interface AttemptConditions {
  /** The answer store has opened. */
  opened: boolean;
  /** Opening the answer store failed. */
  openFailed: boolean;
  answers: AttemptAnswersState["status"];
  /** The exam service says it has no such attempt (only with `recovery-required`). */
  attemptMissing?: boolean;
  /** The submission has been created. */
  submissionOpened: boolean;
  /** The submission still accepts edits. */
  submissionCanEdit: boolean;
  submission: Pick<BackendSubmissionState, "phase" | "error">;
  /** The lockdown lets the student answer (not suspended). */
  answeringAllowed: boolean;
  timeUp: boolean;
  /** The submit confirmation is open. */
  confirmOpen: boolean;
}

export interface AttemptGates {
  storageError: boolean;
  canEdit: boolean;
  canSubmit: boolean;
}

export function attemptGates(c: AttemptConditions): AttemptGates {
  const storageError = c.openFailed || c.answers === "storage-error";
  const blocked = storageError || c.answers === "hydrating" || c.answers === "conflict" || c.answers === "auth-required";
  const canSubmit = c.opened && !blocked && c.submission.phase === "editing" && c.answeringAllowed && !c.timeUp;
  const canEdit = c.opened && !blocked && c.submissionCanEdit && !c.confirmOpen
    && c.answers !== "recovery-required" && c.answers !== "finalized" && c.answeringAllowed && !c.timeUp;
  return { storageError, canEdit, canSubmit };
}

export interface ProblemAction { label: string; onPress: () => void }
export interface Problem { title: string; message: string; actions: ProblemAction[] }

export interface ProblemHandlers {
  retryStorage: () => void;
  confirmConflict: () => void;
  recoverAnswers: () => void;
  recoverSubmission: () => void;
  openSubmit: () => void;
}

/**
 * Anything that stops the student answering is shown as a dialog that says what to do next. The first matching cause
 * wins. Paused answering (suspension, re-sign-in, lost connection) is not a problem here: the host's own panels
 * explain it and must stay reachable.
 */
export function attemptProblem(c: AttemptConditions, handlers: ProblemHandlers): Problem | null {
  const { storageError, canSubmit } = attemptGates(c);
  const submitAction: ProblemAction = { label: examPlayer.problems.submit, onPress: handlers.openSubmit };

  if (storageError) return {
    title: examPlayer.problems.storage.title,
    message: examPlayer.problems.storage.message,
    actions: [{ label: examPlayer.problems.storage.action, onPress: handlers.retryStorage }],
  };
  if (c.answers === "finalized") return {
    title: examPlayer.problems.finalized.title,
    message: examPlayer.problems.finalized.message,
    actions: canSubmit ? [submitAction] : [],
  };
  // A refused sign-in is handled by the app's own "Sign in again" panel, which must stay reachable.
  if (c.answers === "auth-required") return null;
  if (c.answers === "conflict") return {
    title: examPlayer.problems.conflict.title,
    message: examPlayer.problems.conflict.message,
    actions: [{ label: examPlayer.problems.conflict.action, onPress: handlers.confirmConflict }],
  };
  // Recovering or submitting cannot succeed against an attempt the service does not have; only staff can sort it out.
  if (c.answers === "recovery-required" && c.attemptMissing) return {
    title: "Exam attempt not found",
    message: "The exam service has no record of this attempt. Your answers are kept on this device. Contact your examiner.",
    actions: [{ label: "Check again", onPress: handlers.recoverAnswers }],
  };
  if (c.answers === "recovery-required") return {
    title: examPlayer.problems.recovery.title,
    message: examPlayer.problems.recovery.message,
    actions: [{ label: examPlayer.problems.recovery.action, onPress: handlers.recoverAnswers }, ...(canSubmit ? [submitAction] : [])],
  };
  if (c.submission.error || c.submission.phase === "recovery-required" || c.submission.phase === "storage-error") return {
    title: examPlayer.problems.submission.title,
    message: c.submission.error ? examPlayer.submissionErrors[c.submission.error] : examPlayer.problems.submission.message,
    actions: [{ label: examPlayer.problems.submission.action, onPress: handlers.recoverSubmission }],
  };
  if (c.opened && c.timeUp) return {
    title: examPlayer.problems.timeUp.title,
    message: examPlayer.problems.timeUp.message,
    actions: [],
  };
  if (c.submissionOpened && c.submission.phase !== "editing") return {
    title: examPlayer.problems.submitting.title,
    message: examPlayer.problems.submitting.message,
    actions: [],
  };
  return null;
}

/** The ordinary save state, shown quietly in the top bar. */
export function saveStatusText(opened: boolean, answers: AttemptAnswersState["status"]): string {
  if (answers === "reconciling" || answers === "hydrating") return examPlayer.saveStatus.checking;
  if (!opened) return examPlayer.saveStatus.loading;
  if (answers === "offline") return examPlayer.saveStatus.offline;
  if (answers === "saving") return examPlayer.saveStatus.saving;
  return examPlayer.saveStatus.saved;
}
