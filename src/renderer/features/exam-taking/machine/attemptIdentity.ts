import type { AttemptSnapshot } from "@shared/domain/attempt";

/** Recovery may refresh answers and audio URLs, but cannot replace the frozen attempt. */
export function sameAttemptIdentity(original: AttemptSnapshot, fresh: AttemptSnapshot) {
  const questions = (snapshot: AttemptSnapshot) => snapshot.questions.map(q => [q.attemptQuestionId, q.questionType, q.options.map(o => o.optionId)]);
  return fresh.attemptId === original.attemptId && fresh.enrollmentId === original.enrollmentId
    && fresh.examScheduleId === original.examScheduleId && fresh.examPaperId === original.examPaperId
    && fresh.paperVersion === original.paperVersion && Date.parse(fresh.deadlineAt) === Date.parse(original.deadlineAt)
    && JSON.stringify(questions(fresh)) === JSON.stringify(questions(original));
}
