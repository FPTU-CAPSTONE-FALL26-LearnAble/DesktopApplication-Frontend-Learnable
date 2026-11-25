import { getAnswerOperationStatus, getAttempt, getSubmissionOperationStatus, saveAttemptAnswer, submitAttempt } from "@/api/attempt";

/**
 * The exam service calls the answer and submission engines make. They take it as a port, so they never import the
 * API themselves and a test can hand them a fake. Every call keeps the API's own validation and failure kinds.
 */
export interface AttemptService {
  getAttempt: typeof getAttempt;
  answerOperationStatus: typeof getAnswerOperationStatus;
  saveAnswer: typeof saveAttemptAnswer;
  submissionOperationStatus: typeof getSubmissionOperationStatus;
  submit: typeof submitAttempt;
}

/** The real exam service. */
export const examService: AttemptService = {
  getAttempt,
  answerOperationStatus: getAnswerOperationStatus,
  saveAnswer: saveAttemptAnswer,
  submissionOperationStatus: getSubmissionOperationStatus,
  submit: submitAttempt,
};
