import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { setupServer } from "msw/node";
import { questionsResponseSchema } from "@shared/contracts/exam";
import { handlers } from "./handlers";
import { openAvailableMockExams, resetTestDayMock } from "./testDay";

const server = setupServer(...handlers);
const base = new URL("/api/v1", location.href).href;
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("English exam demo", () => {
  it("uses fresh stable session identities for legacy start, admission, and recovery", async () => {
    const legacy = await (await fetch(`${base}/exam-sessions/start`, { method: "POST" })).json();
    expect(legacy).toMatchObject({ sessionId: "phien-thi-demo-en-v1", durationMinutes: 60 });

    resetTestDayMock("several", Date.now() - 120_000);
    openAvailableMockExams();
    for (const [id, expectedId] of [["enr-1", "phien-thi-demo-en-v1"], ["enr-2", "phien-thi-demo-en-v1-enr-2"]]) {
      await fetch(`${base}/exam-enrollments/${id}/device-check`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cameraOk: true, audioOk: true, gestureAvailable: true }),
      });
      const first = await (await fetch(`${base}/exam-enrollments/${id}/start`, { method: "POST" })).json();
      const repeated = await (await fetch(`${base}/exam-enrollments/${id}/start`, { method: "POST" })).json();
      expect(first.sessionId).toBe(expectedId);
      expect(repeated).toMatchObject({ sessionId: expectedId, endsAt: first.endsAt });
      const status = await (await fetch(`${base}/exam-enrollments/${id}`)).json();
      expect(status).toMatchObject({ sessionId: expectedId, status: "inProgress" });
    }
    resetTestDayMock("inProgress");
    const resumed = await (await fetch(`${base}/exam-enrollments/enr-1`)).json();
    expect(resumed).toMatchObject({ sessionId: "phien-thi-demo-en-v1", status: "inProgress" });
  });

  it("serves ten English single-choice questions without grading information", async () => {
    const response = await fetch(`${base}/exam-sessions/phien-thi-demo-en-v1/questions`);
    expect(response.status).toBe(200);
    const body = await response.json();
    const { questions } = questionsResponseSchema.parse(body);
    expect(questions).toHaveLength(10);
    expect(new Set(questions.map((question) => question.stem)).size).toBe(10);
    expect(questions[0]).toMatchObject({
      id: "q1", stem: "Which device is used to type text into a computer?", stemLang: "en",
    });
    expect(questions[9]).toMatchObject({
      id: "q10", stem: "A program starts with a value of 3 and adds 2. What is the new value?",
    });
    expect(Object.keys(body)).toEqual(["questions"]);
    for (const question of body.questions) {
      expect(question.stemLang).toBe("en");
      expect(question.kind ?? "single").toBe("single");
      expect(question.stem).not.toMatch(/^Question\s+\d/i);
      expect(Object.keys(question).sort()).toEqual(["id", "kind", "options", "stem", "stemLang"]);
      expect(question.options).toHaveLength(4);
      expect(question.options.map((option: { id: string }) => option.id)).toEqual(["a", "b", "c", "d"]);
      expect(question.options.map((option: { letter: string }) => option.letter)).toEqual(["A", "B", "C", "D"]);
      for (const option of question.options) expect(Object.keys(option).sort()).toEqual(["id", "letter", "text"]);
    }
  });
});
