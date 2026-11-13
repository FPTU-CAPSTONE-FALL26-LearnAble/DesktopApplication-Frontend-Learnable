import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { setupServer } from "msw/node";
import { handlers } from "./handlers";
import { resetTestDayMock } from "./testDay";
import { tokenStore } from "@/lib/auth/tokenStore";
import { listTodaySchedules } from "@/api/testDay";
import { getAttempt, openScheduleAttempt } from "@/api/attempt";
import { openAttemptAnswers, openBackendSubmission } from "@/features/exam-taking";
import { openAnswerStorage } from "@/lib/autosave/answerStorage";
import { pairFor } from "./session";
const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => { server.resetHandlers(...handlers); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
afterAll(() => server.close());

it("recovers a durable uncertain save and submission across restart while retaining another attempt's legacy bytes", async () => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  await tokenStore.set(pairFor("mock-jwt-token"));
  const candidate = "00000000-0000-4000-8000-000000000002";
  const legacy = await openAnswerStorage(candidate, "phien-thi-demo");
  const old = { key: JSON.stringify([candidate, "phien-thi-demo", "q1"]), candidateId: candidate, sessionId: "phien-thi-demo",
    questionId: "q1", optionId: "a", revision: "old-uuid", synced: 0 as const, updatedAt: "2026-11-03T03:00:00.000Z" };
  await legacy.put(old);
  resetTestDayMock("inProgress");
  const [schedule] = await listTodaySchedules();
  const { attempt: snapshot } = await openScheduleAttempt(schedule.scheduleId, { recoverFirst: true });
  const first = await openAttemptAnswers(snapshot!, candidate);
  const question = snapshot!.questions[0];
  const realFetch = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn(async (...args: Parameters<typeof fetch>) => {
    const response = await realFetch(...args);
    if (args[1]?.method === "PUT") throw new TypeError("response lost");
    return response;
  }));
  first.select(question.attemptQuestionId, question.options[1].optionId);
  // A lost response is an outage: the save stays uncertain until the server is checked.
  await vi.waitFor(() => expect(first.getState().status).toBe("offline"));
  first.close();
  vi.stubGlobal("fetch", realFetch);
  vi.resetModules();
  server.resetHandlers(...(await import("./handlers")).handlers);
  const resumed = await getAttempt(snapshot!.attemptId);
  expect(resumed.deadlineAt).toBe(snapshot!.deadlineAt);
  const restored = await openAttemptAnswers(resumed, candidate);
  expect(restored.getState()).toMatchObject({ status: "saved", answers: { [question.attemptQuestionId]: question.options[1].optionId } });
  const submission = openBackendSubmission(resumed, candidate, restored);
  vi.stubGlobal("fetch", vi.fn(async (...args: Parameters<typeof fetch>) => {
    const response = await realFetch(...args);
    if (String(args[0]).endsWith("/submit")) throw new TypeError("submission response lost");
    return response;
  }));
  await submission.request();
  expect(submission.getState().phase).toBe("recovery-required");
  submission.close(); restored.close();
  vi.stubGlobal("fetch", realFetch);
  const finalSnapshot = await getAttempt(snapshot!.attemptId);
  const finalAnswers = await openAttemptAnswers(finalSnapshot, candidate);
  const recovered = openBackendSubmission(finalSnapshot, candidate, finalAnswers);
  await recovered.retry();
  expect(recovered.getState()).toMatchObject({ phase: "submitted", receipt: { attemptId: snapshot!.attemptId, reason: "Student" } });
  expect(recovered.canEdit).toBe(false);
  expect(await legacy.read()).toEqual([old]);
  recovered.close(); finalAnswers.close(); legacy.close();
});
