export const examPlayerStrings = {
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
} as const;
