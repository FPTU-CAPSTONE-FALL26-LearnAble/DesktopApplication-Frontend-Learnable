import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { setupServer } from "msw/node";
import { handlers, PASSWORD_CHANGE_ACCOUNT } from "./handlers";
import { resetTestDayMock } from "./testDay";
import { login, currentUser } from "@/api/auth";
import { listTodaySchedules } from "@/api/testDay";
import { getAttempt, getAnswerOperationStatus, openScheduleAttempt, saveAttemptAnswer, submitAttempt } from "@/api/attempt";
import { tokenStore } from "@/lib/auth/tokenStore";
import { pairFor } from "./session";
const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
afterAll(() => server.close());

export async function startDemo() {
  const signedIn = await login({ identifier: "student@example.test", password: "demo" });
  const user = await currentUser(signedIn.accessToken, signedIn.universityId);
  await tokenStore.set(pairFor(signedIn.accessToken));
  resetTestDayMock("inProgress");
  const [schedule] = await listTodaySchedules();
  const session = await openScheduleAttempt(schedule.scheduleId, { recoverFirst: true });
  return { snapshot: session.attempt!, user };
}
it("saves numeric revisions, recovers an uncertain save, rejects conflicts and submits the same attempt", async () => {
  const { snapshot } = await startDemo();
  expect(snapshot.questions).toHaveLength(10);
  const question = snapshot.questions[0];
  expect(question.content).toBe("Which device is used to type text into a computer?");
  const operation = { operationId: crypto.randomUUID(), baseRevision: 0, revision: 1, answer: { kind: "Single" as const, selectedOptionIds: [question.options[1].optionId] } };
  const realFetch = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn(async (...args: Parameters<typeof fetch>) => {
    const response = await realFetch(...args);
    if (args[1]?.method === "PUT") throw new TypeError("response lost after commit");
    return response;
  }));
  await expect(saveAttemptAnswer(snapshot.attemptId, question.attemptQuestionId, operation)).rejects.toMatchObject({ detail: { kind: "network" } });
  vi.stubGlobal("fetch", realFetch);
  expect(await getAnswerOperationStatus(snapshot.attemptId, operation.operationId)).toMatchObject({ found: true, acceptedRevision: 1 });
  expect(await saveAttemptAnswer(snapshot.attemptId, question.attemptQuestionId, operation)).toMatchObject({ acceptedRevision: 1 });
  await expect(saveAttemptAnswer(snapshot.attemptId, question.attemptQuestionId, { ...operation, operationId: crypto.randomUUID() })).rejects.toMatchObject({ detail: { code: "ANSWER_REVISION_CONFLICT" } });
  const restored = await getAttempt(snapshot.attemptId);
  expect(restored.answers[0]).toMatchObject({ revision: 1, lastOperationId: operation.operationId });
  expect(restored.deadlineAt).toBe(snapshot.deadlineAt);
  const body = { operationId: crypto.randomUUID(), finalAnswers: [] };
  const submitted = await submitAttempt(snapshot.attemptId, snapshot.deadlineAt, body);
  expect(submitted.receipt).toMatchObject({ attemptId: snapshot.attemptId, reason: "Student" });
  expect(await submitAttempt(snapshot.attemptId, snapshot.deadlineAt, body)).toEqual(submitted);
  expect(await getAttempt(snapshot.attemptId)).toMatchObject({ status: "Submitted", remainingSeconds: 0 });
});
it("finalizes a late save and retrieves the existing receipt without a new submit", async () => {
  const { snapshot } = await startDemo();
  vi.spyOn(Date, "now").mockReturnValue(Date.parse(snapshot.deadlineAt) + 1000);
  const question = snapshot.questions[0];
  await expect(saveAttemptAnswer(snapshot.attemptId, question.attemptQuestionId, { operationId: crypto.randomUUID(), baseRevision: 0, revision: 1,
    answer: { kind: "Single", selectedOptionIds: [question.options[1].optionId] } })).rejects.toMatchObject({ detail: { code: "DEADLINE_REACHED" } });
  expect(await getAttempt(snapshot.attemptId)).toMatchObject({ status: "Submitted", deadlineAt: snapshot.deadlineAt, answers: [], receipt: { reason: "Deadline" } });
});

it("rejects an invalid final-answer batch atomically without finalizing or applying its valid prefix", async () => {
  const { snapshot } = await startDemo();
  const final = (index: number) => ({ operationId: crypto.randomUUID(), attemptQuestionId: snapshot.questions[index].attemptQuestionId,
    baseRevision: 0, revision: 1, answer: { kind: "Single" as const, selectedOptionIds: [snapshot.questions[index].options[0].optionId] } });
  const first = final(0), second = { ...final(1), baseRevision: 1, revision: 2 };
  await expect(submitAttempt(snapshot.attemptId, snapshot.deadlineAt, { operationId: crypto.randomUUID(), finalAnswers: [first, second] }))
    .rejects.toMatchObject({ detail: { status: 409, code: "ANSWER_REVISION_CONFLICT" } });
  expect(await getAttempt(snapshot.attemptId)).toMatchObject({ status: "Active", answers: [], receipt: null });
  expect(await getAnswerOperationStatus(snapshot.attemptId, first.operationId)).toMatchObject({ found: false });
});

it("simulates both account states: ordinary sign-in works, password-change accounts are refused", async () => {
  await expect(login({ identifier: "student@example.test", password: "demo" })).resolves.toMatchObject({ mustChangePassword: false });
  await expect(login({ identifier: PASSWORD_CHANGE_ACCOUNT, password: "demo" })).rejects.toMatchObject({ detail: { kind: "forbidden", code: "PASSWORD_CHANGE_REQUIRED" } });
});
