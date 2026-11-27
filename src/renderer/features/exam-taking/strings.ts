import type { SubmissionError } from "./submission/openBackendSubmission";

export const examPlayerStrings = {
  /** The recorded-audio controls above a question. */
  audioGroup: "Question audio",
  playQuestionAudio: "Play question audio (Ctrl+5)",
  playOptionAudio: (letter: string) => `Play option ${letter}`,
  stopAudio: "Stop audio",
  audioLoading: "Loading audio…",
  audioUnavailable: "Audio for this item is not available. The text on screen is the same.",
  singleChoice: "Multiple choice",
  multipleResponse: "Multiple response",
  coding: "Coding (C)",
  essay: "Essay",
  plantUml: "PlantUML",
  /** Added to an Essay question's text, so the limit is read with the question. */
  essayWordLimit: (maxWords: number) => `Word limit: ${maxWords.toLocaleString("en-US")} words.`,
  /** Added to a PlantUML question's text: what to type, since the field's own label is the essay one. */
  plantUmlHint: "Write your PlantUML code in the field below. It is not drawn.",
  /** The essay count line; the limit is advisory and going over it never blocks typing. */
  essayWords: (words: number, maxWords: number | null) => {
    const count = `${words.toLocaleString("en-US")} ${words === 1 ? "word" : "words"}`;
    if (maxWords === null) return count;
    return words > maxWords
      ? `${count}, ${(words - maxWords).toLocaleString("en-US")} over the ${maxWords.toLocaleString("en-US")}-word limit`
      : `${words.toLocaleString("en-US")} of ${maxWords.toLocaleString("en-US")} words`;
  },
  essayLines: (lines: number) => `${lines.toLocaleString("en-US")} ${lines === 1 ? "line" : "lines"}`,
  /** Said once, politely, when the count goes over the limit, and once when it comes back under. */
  essayOverLimit: (maxWords: number) => `Over the ${maxWords.toLocaleString("en-US")}-word limit. You can keep writing.`,
  essayWithinLimit: (maxWords: number) => `Back within the ${maxWords.toLocaleString("en-US")}-word limit.`,
  /** Said assertively when text beyond the exam service's limit is refused. */
  essayTooLong: (maxCharacters: number) =>
    `The answer has reached the ${maxCharacters.toLocaleString("en-US")}-character limit. Text beyond it was not added.`,
  /** Section labels in a Coding question's statement. */
  codingInput: "Input",
  codingOutput: "Output",
  codingConstraints: "Constraints",
  codingLimits: (cpuSeconds: number, memoryKb: number) =>
    `Limits: ${cpuSeconds} ${cpuSeconds === 1 ? "second" : "seconds"} of CPU time, ${Math.round(memoryKb / 1024)} MB of memory.`,
  /** Spoken after each change to a multiple-response selection. */
  selectedCount: (count: number) => count === 0 ? "No options selected" : count === 1 ? "1 option selected" : `${count} options selected`,
  invalidQuestions: "The exam contains invalid or unsupported questions. Reload the exam or ask your examiner for help.",
  invalidAnswer: "A saved answer does not match this exam's options. Your saved work has been retained. Ask your examiner for help.",
  cannotClear: "Clearing an answer is not supported by this exam yet. Your saved answer has been retained.",
  /** Read with the contents heading when the live exam opens. */
  entryTimeRemaining: (minutes: number) => `Time remaining: about ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
  /** Said once, politely, when answers can no longer reach the service and no lockdown banner already says so. */
  offlineNotice: "The exam service cannot be reached. You can keep answering. Your answers are saved on this device and will be sent when the service is reachable.",
  /** Said once when saving resumes after an outage that only this screen reported. */
  backOnline: "The connection is back. Your answers are being sent.",
  /** The live attempt could not be read, or is not this attempt. */
  attemptLoadFailed: "Unable to load a valid exam attempt. Editing remains blocked. Recover the same attempt; its original deadline remains in effect.",
  retryLoad: "Try again",
  attemptLoading: "Loading exam attempt…",
  /** A closed attempt: submitted (and, under lockdown, its receipt still being checked), cancelled, or unanswerable. */
  checkingSubmission: "Checking submission. Editing is closed.",
  attemptSubmitted: "Attempt submitted. Editing is closed.",
  attemptCancelled: "Attempt cancelled. Editing is closed.",
  unsupportedPaper: (questionTypes: readonly string[]) =>
    `Unsupported paper: ${questionTypes.join(", ")}. Editing is blocked. Contact your examiner. Your attempt and original deadline remain in effect.`,
  /** Why a submission stopped, keyed by the submission's error code. */
  submissionErrors: {
    pending: "Submission is pending. Recover the same request and receipt.",
    "storage-unrecoverable": "Unable to recover submission storage. Saved work is retained. Retry storage recovery.",
    "accepted-receipt-not-saved": "The server accepted submission, but the receipt could not be saved locally. Retry receipt recovery.",
    "finalized-receipt-not-saved": "The attempt is finalized, but its receipt could not be saved locally. Retry receipt recovery.",
    "recovery-not-recorded": "Unable to record receipt recovery. Editing remains closed. Retry storage.",
    "answers-need-recovery": "Answers need recovery before submission. Pending selections are retained.",
    "submission-not-recorded": "Unable to record submission on this device. No submission was sent. Retry storage.",
    "sign-in-required": "Sign in again to recover submission. Saved work is retained.",
    unconfirmed: "Submission is unconfirmed. Editing remains closed. Recover the same request and receipt.",
  } satisfies Record<SubmissionError, string>,
} as const;
