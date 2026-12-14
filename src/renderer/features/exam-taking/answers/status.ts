import { isFailureKind } from "@/api/client";
import type { BackendAnswerRecord } from "./storage";

/** What the answers engine tells the player about saving. */
export type AnswersStatus = "saved" | "saving" | "offline" | "storage-error" | "recovery-required" | "hydrating"
  | "reconciling" | "conflict" | "auth-required" | "finalized";

/** States in which nothing is edited or sent until the student, or a recovery, settles them. */
const HALTED: readonly AnswersStatus[] = ["storage-error", "recovery-required", "conflict", "auth-required"];
export const isHalted = (status: AnswersStatus) => HALTED.includes(status);

/** A run waits for a save only while one can still arrive; otherwise it is refused at once. */
const UNSAVEABLE: readonly AnswersStatus[] = [...HALTED, "offline", "finalized"];
export const cannotSave = (status: AnswersStatus) => UNSAVEABLE.includes(status);

/** The status once a journal is opened and checked against the snapshot. */
export function openedStatus(terminal: boolean, conflicts: ReadonlySet<string>, record: BackendAnswerRecord): AnswersStatus {
  return terminal ? "finalized" : conflicts.size ? "conflict" : record.questions.some(q => q.draft) ? "saving" : "saved";
}

/**
 * The status after a save or check whose outcome is unknown. A refused sign-in is asked for; an outage is announced
 * as one, except before the first check against the server, when nothing is safe to edit yet; anything else needs
 * recovery. A storage error, already shown, is kept.
 */
export function failureStatus(error: unknown, current: AnswersStatus, outage: boolean, hydrated: boolean): AnswersStatus {
  if (current === "storage-error") return current;
  return isFailureKind(error, "unauthorized") ? "auth-required" : outage ? (hydrated ? "offline" : "hydrating") : "recovery-required";
}
