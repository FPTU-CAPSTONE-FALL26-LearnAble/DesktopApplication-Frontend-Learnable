export const examPlayerStrings = {
  singleChoice: "Multiple choice",
  multipleResponse: "Multiple response",
  coding: "Coding (C)",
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
