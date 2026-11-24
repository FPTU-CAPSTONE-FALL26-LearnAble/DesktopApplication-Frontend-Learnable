/**
 * Why the exam service would not start an attempt, by its stable refusal code, and what the student does about it:
 * wait for the exam to open, accept the activity policy, see the invigilator, or report that the exam itself is misconfigured.
 */
export const START_REFUSALS = {
  EXAM_NOT_OPEN: "wait",
  ACTIVITY_CONSENT_REQUIRED: "consent",
  // Camera-recorded exams need the recording policy accepted first. The desktop has no recording-consent screen yet,
  // so the student is pointed to the website or the invigilator, then retries.
  RECORDING_CONSENT_REQUIRED: "invigilator",
  CHECK_IN_REQUIRED: "invigilator",
  CAMERA_REQUIRED_UNAVAILABLE: "invigilator",
  ENTRY_WINDOW_CLOSED: "invigilator",
  EXAM_UNAVAILABLE: "invigilator",
  PAPER_UNAVAILABLE: "exam-problem",
  TIMING_CONFIGURATION_CONFLICT: "exam-problem",
  INVALID_RECORDING_POLICY: "exam-problem",
} as const;
export type StartRefusal = keyof typeof START_REFUSALS;
export type StartRefusalOutcome = (typeof START_REFUSALS)[StartRefusal];

export const isStartRefusal = (code: unknown): code is StartRefusal =>
  typeof code === "string" && Object.prototype.hasOwnProperty.call(START_REFUSALS, code);
export const startRefusalOutcome = (refusal: StartRefusal): StartRefusalOutcome => START_REFUSALS[refusal];

const PREFIX = "start-refused:";
/** The lockdown release reason main publishes for a typed start refusal. */
export const startRefusalReason = (refusal: StartRefusal) => `${PREFIX}${refusal}`;
/** The typed start refusal a released lockdown reports, or null for any other release. */
export function startRefusalOf(reason: string | null | undefined): StartRefusal | null {
  const code = reason?.startsWith(PREFIX) ? reason.slice(PREFIX.length) : null;
  return isStartRefusal(code) ? code : null;
}

/** Admission was refused by the exam service for a stable reason. Carries the code only. */
export class StartRefused extends Error {
  constructor(readonly refusal: StartRefusal) { super(`Start refused: ${refusal}`); this.name = "StartRefused"; }
}
