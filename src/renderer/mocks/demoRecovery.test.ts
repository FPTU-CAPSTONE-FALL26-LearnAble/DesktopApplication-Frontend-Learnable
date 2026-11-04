import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { AutosaveQueue } from "@/lib/autosave/queue";
import { openAnswerStorage } from "@/lib/autosave/answerStorage";
import { handlers } from "@/mocks/handlers";
import { resetTestDayMock } from "@/mocks/testDay";

const server = setupServer(...handlers);
const base = new URL("/api/v1", location.href).href;
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

describe("English demo attempt recovery", () => {
  it("isolates old answers and receipts and recovers the new session's saved answers", async () => {
    vi.stubGlobal("indexedDB", new IDBFactory());
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    const candidateId = "sv-001", oldSessionId = "phien-thi-demo";
    const oldAnswers = await openAnswerStorage(candidateId, oldSessionId);
    const oldRows = ["q1", "q11", "q60"].map((questionId) => ({
      key: JSON.stringify([candidateId, oldSessionId, questionId]), candidateId, sessionId: oldSessionId,
      questionId, optionId: "a", revision: `old-${questionId}`, synced: 0 as const,
      updatedAt: "2026-11-03T03:00:00.000Z",
    }));
    const queues: AutosaveQueue[] = [];
    try {
      for (const row of oldRows) await oldAnswers.put(row);
      const oldReceipt = await (await fetch(`${base}/exam-sessions/${oldSessionId}/submit`, { method: "POST" })).json();

      resetTestDayMock("inProgress");
      const status = await (await fetch(`${base}/exam-enrollments/enr-1`)).json();
      const session = await (await fetch(`${base}/exam-sessions/${status.sessionId}`)).json();
      expect(session.sessionId).toBe("phien-thi-demo-en-v1");
      expect(session.submission).toEqual({ status: "in_progress" });

      const sent: unknown[] = [];
      server.use(http.put(`${base}/exam-sessions/${session.sessionId}/answers`, async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ saved: true });
      }));
      const createQueue = () => {
        const queue = new AutosaveQueue({
          candidateId, sessionId: session.sessionId, onStatus: () => {},
          flush: async (answer) => {
            const response = await fetch(`${base}/exam-sessions/${session.sessionId}/answers`, {
              method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(answer),
            });
            expect(response.status).toBe(200);
          },
        });
        queues.push(queue);
        return queue;
      };
      const queue = createQueue();
      expect(await queue.init()).toEqual({});
      await queue.waitForSaved();
      expect(sent).toEqual([]);
      await queue.enqueue("q1", "b");
      await queue.waitForSaved();
      expect(sent).toEqual([expect.objectContaining({ questionId: "q1", optionId: "b" })]);
      queue.dispose();
      expect(await createQueue().init()).toEqual({ q1: "b" });
      expect(await oldAnswers.read()).toEqual(oldRows);
      const retainedReceipt = await (await fetch(`${base}/exam-sessions/${oldSessionId}/submit`, { method: "POST" })).json();
      expect(retainedReceipt).toEqual(oldReceipt);
    } finally {
      queues.forEach((queue) => queue.dispose());
      oldAnswers.close();
    }
  });
});
