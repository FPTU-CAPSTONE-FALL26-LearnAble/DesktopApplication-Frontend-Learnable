import { afterEach, describe, expect, it, vi } from "vitest";
import { getExamSession, getSessionQuestions, saveAnswer, submitExam } from "./exam";

vi.mock("@/lib/auth/tokenStore", () => ({ tokenStore: { get: async () => null } }));
afterEach(() => vi.unstubAllGlobals());

const question = { id: "question17", stem: "Stem", options: [
  { id: "opaque-a", letter: "A", text: "Same label" }, { id: "opaque-b", letter: "B", text: "Same label" },
] };

describe("live exam question transport", () => {
  it("sends a stable idempotency key on submission", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ submittedAt: "2026-10-31T03:00:00.000Z" })));
    vi.stubGlobal("fetch", fetch);
    await submitExam("session17", "intent17");
    expect(fetch).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ headers: { "Idempotency-Key": "intent17" } }));
  });
  it("validates authoritative receipts and keeps legacy status explicitly absent", async () => {
    const session = { sessionId: "s", examName: "Exam", durationMinutes: 60, endsAt: "2026-10-31T04:00:00.000Z" };
    const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(session)))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...session, submission: { status: "submitted", submittedAt: "invalid" } })));
    vi.stubGlobal("fetch", fetch);
    expect((await getExamSession("s")).submission).toBeUndefined();
    await expect(getExamSession("s")).rejects.toMatchObject({ detail: { kind: "parse" } });
  });
  it("keeps stable choice IDs on load and sends them unchanged on save", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ questions: [question] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ saved: true })));
    vi.stubGlobal("fetch", fetch);
    expect(await getSessionQuestions("session17")).toEqual([question]);
    const body = { questionId: question.id, optionId: question.options[1].id, clientTimestamp: "2026-10-31T03:00:00.000Z" };
    await saveAnswer("session17", body);
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual(body);
  });

  it("rejects an unsupported discriminator before schema parsing could strip it", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ questions: [{ ...question, kind: "multi" }] }))));
    await expect(getSessionQuestions("session17")).rejects.toMatchObject({ detail: { kind: "parse" } });
  });
});
