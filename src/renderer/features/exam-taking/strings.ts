export const examPlayerStrings = {
  singleChoice: "Multiple choice",
  multipleResponse: "Multiple response",
  /** Spoken after each change to a multiple-response selection. */
  selectedCount: (count: number) => count === 0 ? "No options selected" : count === 1 ? "1 option selected" : `${count} options selected`,
  invalidQuestions: "The exam contains invalid or unsupported questions. Reload the exam or ask your examiner for help.",
  invalidAnswer: "A saved answer does not match this exam's options. Your saved work has been retained. Ask your examiner for help.",
  cannotClear: "Clearing an answer is not supported by this exam yet. Your saved answer has been retained.",
} as const;
