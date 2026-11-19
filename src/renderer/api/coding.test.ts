import { afterEach, describe, expect, it, vi } from "vitest";
import { CODE_RUN_LIMIT_MS, CodeRunFailed, codeRunPollDelay, getCodingJob, runCode, startCodeRun } from "./coding";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; path: string; method: string; status: number; response: string; request?: unknown }[] };
const wire = (name: string) => __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const data = (name: string) => JSON.parse(wire(name).response).data;
const created = data("coding-created");
const question = created.questions.find((q: { questionType: string }) => q.questionType === "Coding");
const target = { attemptId: created.attemptId as string, questionId: question.attemptQuestionId as string };
afterEach(() => vi.unstubAllGlobals());

describe("exam service coding contract", () => {
  it("starts a run of the saved revision at the provider's route and reads the queued job", async () => {
    const accepted = wire("code-run-accepted");
    const fetcher = vi.fn<typeof fetch>(async () => new Response(accepted.response, { status: accepted.status }));
    vi.stubGlobal("fetch", fetcher);
    const { operationId, expectedRevision } = accepted.request as { operationId: string; expectedRevision: number };
    await expect(startCodeRun(target, operationId, expectedRevision)).resolves.toEqual(data("code-run-accepted"));
    const [url, init] = fetcher.mock.calls[0];
    expect([url, init?.method]).toEqual([`/api/v1${accepted.path}`, "POST"]);
    expect(JSON.parse(String(init?.body))).toEqual(accepted.request);
  });

  it.each(["code-run-unsaved", "code-run-stale-revision", "code-run-limit", "code-run-finalized"])(
    "keeps the exam service's reason when it refuses a run (%s)", async name => {
      const refused = wire(name);
      vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => new Response(refused.response, { status: refused.status })));
      const reason = JSON.parse(refused.response).message;
      await expect(startCodeRun(target, crypto.randomUUID(), 1)).rejects.toMatchObject({
        detail: { kind: "conflict", code: "CODING_REQUEST_REJECTED", message: reason },
      });
    });

  it.each(["coding-job-pending", "coding-job-running", "coding-job-accepted", "coding-job-wrong-answer", "coding-job-compile-error",
    "coding-job-runtime-error", "coding-job-time-limit", "coding-job-infrastructure-failed"])("reads the provider %s poll", async name => {
    const polled = wire(name);
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => new Response(polled.response)));
    const expected = data(name);
    await expect(getCodingJob(expected.submissionId)).resolves.toEqual(expected);
  });

  it.each<[string, (job: Record<string, unknown>) => void]>([
    ["results before the run completes", job => { job.status = "Running"; }],
    ["a completed run without results", job => { job.publicResults = null; }],
    ["an unknown verdict", job => { (job.publicResults as { verdict: string }[])[0].verdict = "MemoryLimitExceeded"; }],
    ["a graded submission's status", job => { job.status = "Submitted"; job.publicResults = null; }],
    ["another job's identity", job => { job.submissionId = crypto.randomUUID(); }],
  ])("rejects %s", async (_name, mutate) => {
    const envelope = JSON.parse(wire("coding-job-accepted").response);
    const submissionId = envelope.data.submissionId;
    mutate(envelope.data);
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => new Response(JSON.stringify(envelope))));
    await expect(getCodingJob(submissionId)).rejects.toMatchObject({ detail: { kind: "parse" } });
  });
});

describe("a run from start to results", () => {
  /** A fake clock the waits advance, so the poll schedule can be read back. */
  function clock() {
    let time = 0;
    const waits: number[] = [];
    return { waits, now: () => time, wait: vi.fn(async (ms: number) => { waits.push(ms); time += ms; }) };
  }
  const respond = (...bodies: (string | Error)[]) => {
    const fetcher = vi.fn<typeof fetch>(async () => {
      const next = bodies.length > 1 ? bodies.shift()! : bodies[0];
      if (next instanceof Error) throw next;
      return new Response(next, { status: JSON.parse(next).success ? 200 : 409 });
    });
    vi.stubGlobal("fetch", fetcher);
    return fetcher;
  };

  it("polls the queued run until it completes, every second at first", async () => {
    const pending = wire("code-run-accepted").response, done = JSON.parse(wire("coding-job-accepted").response);
    done.data.submissionId = data("code-run-accepted").submissionId;
    const running = JSON.parse(wire("coding-job-running").response);
    running.data.submissionId = done.data.submissionId;
    const fetcher = respond(pending, pending, JSON.stringify(running), JSON.stringify(done));
    const time = clock();
    await expect(runCode(target, 1, time)).resolves.toEqual(done.data);
    expect(time.waits).toEqual([1_000, 1_000, 1_000]);
    expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual([`/api/v1${wire("code-run-accepted").path}`,
      ...Array(3).fill(`/api/v1/me/coding-jobs/${done.data.submissionId}`)]);
  });

  it("slows to every two seconds after five and gives up at thirty, telling which run it left", async () => {
    const pending = wire("code-run-accepted").response;
    respond(pending);
    const time = clock();
    const failure = runCode(target, 1, time);
    await expect(failure).rejects.toBeInstanceOf(CodeRunFailed);
    await expect(failure).rejects.toMatchObject({ reason: "timeout", submissionId: data("code-run-accepted").submissionId });
    expect(time.waits).toEqual([...Array(5).fill(1_000), ...Array(12).fill(2_000), 1_000]);
    expect(time.now()).toBe(CODE_RUN_LIMIT_MS);
    expect([0, 4_999, 5_000].map(codeRunPollDelay)).toEqual([1_000, 1_000, 2_000]);
  });

  it("reports a sandbox failure as a run that couldn't finish", async () => {
    const failed = JSON.parse(wire("coding-job-infrastructure-failed").response);
    failed.data.submissionId = data("code-run-accepted").submissionId;
    respond(wire("code-run-accepted").response, JSON.stringify(failed));
    await expect(runCode(target, 1, clock())).rejects.toMatchObject({ reason: "infrastructure" });
  });

  it("sends a lost start again as the same run and keeps polling through a lost poll", async () => {
    const done = JSON.parse(wire("coding-job-accepted").response);
    done.data.submissionId = data("code-run-accepted").submissionId;
    const fetcher = respond(new TypeError("offline"), wire("code-run-accepted").response, new TypeError("offline"), JSON.stringify(done));
    const operationId = crypto.randomUUID();
    await expect(runCode(target, 1, { ...clock(), operationId })).resolves.toMatchObject({ status: "Completed" });
    const starts = fetcher.mock.calls.filter(([, init]) => init?.method === "POST");
    expect(starts.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([{ operationId, expectedRevision: 1 }, { operationId, expectedRevision: 1 }]);
  });

  it("passes a refusal straight through without polling", async () => {
    const fetcher = respond(wire("code-run-limit").response);
    await expect(runCode(target, 1, clock())).rejects.toMatchObject({ detail: { kind: "conflict", code: "CODING_REQUEST_REJECTED" } });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("stops waiting when the run is abandoned", async () => {
    respond(wire("code-run-accepted").response);
    const controller = new AbortController();
    const running = runCode(target, 1, { signal: controller.signal });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    controller.abort();
    await expect(running).rejects.toMatchObject({ name: "AbortError" });
  });
});
