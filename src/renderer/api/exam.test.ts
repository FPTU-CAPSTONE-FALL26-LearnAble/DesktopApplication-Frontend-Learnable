import { afterEach, describe, expect, it, vi } from "vitest";
import * as exam from "./exam";
import { getExamSession, getSessionQuestions, saveAnswer, submitExam } from "./exam";

const issuer = vi.hoisted(() => ({ url: undefined as string | undefined }));
vi.mock("./admission", () => ({ get developmentIssuer() { return issuer.url; } }));
vi.mock("@/lib/auth/tokenStore", () => ({ tokenStore: { get: async () => "student-token" } }));
afterEach(() => { vi.unstubAllGlobals(); issuer.url = undefined; });

const question = { id: "question17", stem: "Stem", options: [
  { id: "opaque-a", letter: "A", text: "Same label" }, { id: "opaque-b", letter: "B", text: "Same label" },
] };
const body = { questionId: question.id, optionId: question.options[1].id, clientTimestamp: "2026-10-31T03:00:00.000Z" };

describe("exam-session calls outside the development fixture", () => {
  it("never leave the app when no development fixture issuer is configured", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(getExamSession("s")).rejects.toThrow();
    await expect(getSessionQuestions("s")).rejects.toThrow();
    await expect(saveAnswer("s", body)).rejects.toThrow();
    await expect(submitExam("s", "intent")).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("offer no way to start an exam session", () => {
    expect(Object.keys(exam)).not.toContain("startExamSession");
  });
});

describe("development fixture exam-session transport", () => {
  const fixture = "http://127.0.0.1:4319";
  it("sends every call to the fixture issuer without the student's token", async () => {
    issuer.url = fixture;
    const fetch = vi.fn(async () => new Response(JSON.stringify({ submittedAt: "2026-10-31T03:00:00.000Z" })));
    vi.stubGlobal("fetch", fetch);
    await submitExam("session17", "intent17");
    expect(fetch).toHaveBeenCalledWith(`${fixture}/exam-sessions/session17/submit`,
      expect.objectContaining({ headers: { "Idempotency-Key": "intent17" } }));
  });
  it("reads the fixture's session identifier as the attempt's identifier", async () => {
    issuer.url = fixture;
    const wire = { sessionId: "attempt17", examName: "Exam", durationMinutes: 60, endsAt: "2026-10-31T04:00:00.000Z" };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(wire))));
    const attempt = await getExamSession("attempt17");
    expect(attempt).toMatchObject({ attemptId: "attempt17", examName: "Exam" });
    expect(attempt).not.toHaveProperty("sessionId");
  });
  it("validates authoritative receipts and keeps legacy status explicitly absent", async () => {
    issuer.url = fixture;
    const session = { sessionId: "s", examName: "Exam", durationMinutes: 60, endsAt: "2026-10-31T04:00:00.000Z" };
    const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(session)))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...session, submission: { status: "submitted", submittedAt: "invalid" } })));
    vi.stubGlobal("fetch", fetch);
    expect((await getExamSession("s")).submission).toBeUndefined();
    await expect(getExamSession("s")).rejects.toMatchObject({ detail: { kind: "parse" } });
  });
  it("keeps stable choice IDs on load and sends them unchanged on save", async () => {
    issuer.url = fixture;
    const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ questions: [question] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ saved: true })));
    vi.stubGlobal("fetch", fetch);
    expect(await getSessionQuestions("session17")).toEqual([question]);
    await saveAnswer("session17", body);
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual(body);
  });
  it("rejects an unsupported discriminator before schema parsing could strip it", async () => {
    issuer.url = fixture;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ questions: [{ ...question, kind: "multi" }] }))));
    await expect(getSessionQuestions("session17")).rejects.toMatchObject({ detail: { kind: "parse" } });
  });
});
