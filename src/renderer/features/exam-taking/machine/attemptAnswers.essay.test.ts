import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { ESSAY_TEXT_MAX } from "@shared/contracts/attempt";
import { serverClock } from "@/lib/time/serverClock";
import { createBackendAnswerStorage } from "../persistence/backendAnswerStorage";
import { openAttemptAnswers } from "./attemptAnswers";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string }[] };
const wire = (name: string) => __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const created = () => JSON.parse(wire("created").response).data as AttemptSnapshot;
const essay = (snapshot: AttemptSnapshot) => snapshot.questions.find(q => q.questionType === "Essay")!;
/** A snapshot whose essay already has `text` saved at revision 1. */
function savedEssay(text: string) {
  const data = created();
  data.answers = [{ attemptQuestionId: essay(data).attemptQuestionId, answer: { kind: "Essay", selectedOptionIds: null, text },
    revision: 1, lastOperationId: crypto.randomUUID(), serverSavedAt: data.serverNow }];
  return data;
}
/** Acknowledges each save as the exam service does: at the revision it asked for. */
function service(data: AttemptSnapshot, gate?: () => Promise<void>) {
  const fetcher = vi.fn<typeof fetch>(async (url, init) => {
    if (init?.method !== "PUT") throw new Error(`unexpected ${String(url)}`);
    await gate?.();
    const body = JSON.parse(String(init.body));
    const envelope = JSON.parse(wire("single-save").response);
    Object.assign(envelope.data, { attemptId: data.attemptId, attemptQuestionId: String(url).split("/").pop(),
      operationId: body.operationId, acceptedRevision: body.revision, serverNow: data.serverNow, deadlineAt: data.deadlineAt });
    return new Response(JSON.stringify(envelope));
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
const bodies = (fetcher: ReturnType<typeof service>) =>
  fetcher.mock.calls.filter(([, init]) => init?.method === "PUT").map(([, init]) => JSON.parse(String(init?.body)));
beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  serverClock.sync(created().serverNow, Date.now(), Date.now());
});
afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("saves an essay exactly as typed, as the exam service's Essay answer, and journals it (T3)", async () => {
  const data = created(), question = essay(data);
  const fetcher = service(data);
  const answers = await openAttemptAnswers(data, "essay-save");
  try {
    const text = "  First line.\n\nSecond   line.  ";
    answers.setText(question.attemptQuestionId, text);
    await vi.waitFor(() => expect(answers.getState().status).toBe("saved"));
    expect(bodies(fetcher)).toEqual([expect.objectContaining({ baseRevision: 0, revision: 1, answer: { kind: "Essay", text } })]);
    expect(answers.getState().answers).toEqual({ [question.attemptQuestionId]: text });
    expect(createBackendAnswerStorage("essay-save", data.attemptId).read()?.questions
      .find(q => q.questionId === question.attemptQuestionId)?.accepted).toEqual(expect.objectContaining({ revision: 1, selectedOptionIds: [], text }));
  } finally { answers.close(); }
});

it("sends only the newest text after a save in flight (T3)", async () => {
  const data = created(), question = essay(data);
  let release!: () => void;
  const first = new Promise<void>(resolve => { release = resolve; });
  let calls = 0;
  const fetcher = service(data, () => calls++ === 0 ? first : Promise.resolve());
  const answers = await openAttemptAnswers(data, "essay-inflight");
  try {
    answers.setText(question.attemptQuestionId, "One");
    answers.setText(question.attemptQuestionId, "One two");
    answers.setText(question.attemptQuestionId, "One two three");
    release();
    await vi.waitFor(() => expect(answers.getState().status).toBe("saved"));
    expect(bodies(fetcher).map(b => [b.revision, b.answer.text])).toEqual([[1, "One"], [2, "One two three"]]);
  } finally { answers.close(); }
});

it("clears saved text with an empty one, and sends nothing for text never saved (T4)", async () => {
  const data = savedEssay("Draft"), question = essay(data);
  const fetcher = service(data);
  const answers = await openAttemptAnswers(data, "essay-clear");
  try {
    expect(answers.getState().answers).toEqual({ [question.attemptQuestionId]: "Draft" });
    answers.clear(question.attemptQuestionId);
    await vi.waitFor(() => expect(answers.getState()).toEqual({ status: "saved", answers: {} }));
    expect(bodies(fetcher).map(b => b.answer)).toEqual([{ kind: "Essay", text: "" }]);
  } finally { answers.close(); }

  const fresh = created();
  const untouched = service(fresh);
  const other = await openAttemptAnswers(fresh, "essay-clear-unsaved");
  try {
    other.setText(essay(fresh).attemptQuestionId, "");
    other.clear(essay(fresh).attemptQuestionId);
    expect(untouched).not.toHaveBeenCalled();
  } finally { other.close(); }
});

it("does not resend unchanged text, and saves whitespace-only text (T5)", async () => {
  const data = savedEssay("Same"), question = essay(data);
  const fetcher = service(data);
  const answers = await openAttemptAnswers(data, "essay-same");
  try {
    answers.setText(question.attemptQuestionId, "Same");
    expect(fetcher).not.toHaveBeenCalled();
    answers.setText(question.attemptQuestionId, "   ");
    await vi.waitFor(() => expect(answers.getState().status).toBe("saved"));
    expect(bodies(fetcher).map(b => b.answer)).toEqual([{ kind: "Essay", text: "   " }]);
  } finally { answers.close(); }
});

it("refuses text over the exam service's limit and text for another question type", async () => {
  const data = created(), question = essay(data);
  const fetcher = service(data);
  const answers = await openAttemptAnswers(data, "essay-limit");
  try {
    answers.setText(question.attemptQuestionId, "x".repeat(ESSAY_TEXT_MAX + 1));
    answers.setText(data.questions.find(q => q.questionType === "Single")!.attemptQuestionId, "text");
    expect(fetcher).not.toHaveBeenCalled();
    expect(answers.getState()).toEqual({ status: "saved", answers: {} });
  } finally { answers.close(); }
});

it("keeps typed text in the journal through an outage and sends it once the service returns (T6)", async () => {
  const data = created(), question = essay(data);
  let down = true;
  const ok = service(data);
  const fetcher = vi.fn<typeof fetch>(async (url, init) => {
    if (down) throw new TypeError("network down");
    if (init?.method === "PUT") return ok(url, init);
    if (String(url).includes("/operations/status")) {
      const body = JSON.parse(String(init?.body ?? "{}"));
      return new Response(JSON.stringify({ success: true, message: "", errors: null, data: { attemptId: data.attemptId, serverNow: data.serverNow,
        operations: [{ operationId: body.operationIds?.[0] ?? body.operationId, found: false, operationType: null, acceptedRevision: null, processedAt: null }] } }));
    }
    return new Response(wire("created").response);
  });
  vi.stubGlobal("fetch", fetcher);
  const answers = await openAttemptAnswers(data, "essay-outage");
  try {
    answers.setText(question.attemptQuestionId, "Written offline");
    await vi.waitFor(() => expect(answers.getState().status).toBe("offline"));
    answers.setText(question.attemptQuestionId, "Written offline, still typing");
    expect(answers.getState().answers).toEqual({ [question.attemptQuestionId]: "Written offline, still typing" });
    expect(createBackendAnswerStorage("essay-outage", data.attemptId).read()?.questions
      .find(q => q.questionId === question.attemptQuestionId)?.draft?.text).toBe("Written offline, still typing");
    down = false;
    answers.recover();
    await vi.waitFor(() => expect(answers.getState().status).toBe("saved"), { timeout: 5_000 });
    expect(ok.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).answer.text).at(-1)).toBe("Written offline, still typing");
  } finally { answers.close(); }
});
