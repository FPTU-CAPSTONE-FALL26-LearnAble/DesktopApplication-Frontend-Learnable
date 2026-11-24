import { z } from "zod";
import { ApiFailure, request } from "./client";

/**
 * Coding runs against the exam service's sandbox. A run tests the answer the exam service has saved at a revision, never
 * code sent with the request, and only against the question's public examples. Runs are asynchronous: starting one
 * queues a job, and the job is polled until it completes.
 */

const id = z.string().uuid();
/** Only these verdicts reach a student. A sandbox fault fails the whole job instead (`InfrastructureFailed`). */
const verdict = z.enum(["Accepted", "WrongAnswer", "TimeLimitExceeded", "CompilationError", "RuntimeError"]);
export const codingPublicResultSchema = z.object({
  verdict, stdout: z.string().nullable(), stderr: z.string().nullable(), compilationOutput: z.string().nullable(),
});
/** A run's job. Graded submissions report only "Submitted" and are never polled here. */
export const codingRunJobSchema = z.object({
  submissionId: id,
  status: z.enum(["Pending", "Dispatching", "Running", "Completed", "InfrastructureFailed"]),
  publicResults: z.array(codingPublicResultSchema).nullable().optional(),
}).refine(job => (job.status === "Completed") === Array.isArray(job.publicResults), "Results only when completed");
export type CodingRunJob = z.infer<typeof codingRunJobSchema>;
export type CodingPublicResult = z.infer<typeof codingPublicResultSchema>;

export interface CodeRunTarget { attemptId: string; questionId: string }

/** Queues a run of the answer saved at `expectedRevision`. Sending the same `operationId` again returns the same job. */
export async function startCodeRun(target: CodeRunTarget, operationId: string, expectedRevision: number): Promise<CodingRunJob> {
  const job = await request(`/exam-attempts/${encodeURIComponent(target.attemptId)}/questions/${encodeURIComponent(target.questionId)}/code-runs`,
    codingRunJobSchema, { method: "POST", envelope: true, cache: "no-store", json: { operationId, expectedRevision } });
  return job;
}

export async function getCodingJob(submissionId: string): Promise<CodingRunJob> {
  const job = await request(`/me/coding-jobs/${encodeURIComponent(submissionId)}`, codingRunJobSchema, { envelope: true, cache: "no-store" });
  if (job.submissionId !== submissionId) throw new ApiFailure({ kind: "parse" });
  return job;
}

/** Why a run produced no results. A refusal or other HTTP failure is thrown as the `ApiFailure` itself. */
export class CodeRunFailed extends Error {
  constructor(public readonly reason: "infrastructure" | "timeout", public readonly submissionId: string) {
    super(`code-run:${reason}`);
    this.name = "CodeRunFailed";
  }
}

/** How long a run is polled before the student is told it couldn't run. */
export const CODE_RUN_LIMIT_MS = 30_000;
/** Every second for the first five seconds, then every two. */
export const codeRunPollDelay = (elapsedMs: number) => elapsedMs < 5_000 ? 1_000 : 2_000;

export interface RunCodeOptions {
  operationId?: string;
  signal?: AbortSignal;
  /** Test seams. */
  wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => number;
}

const abortError = () => new DOMException("Code run aborted", "AbortError");
function delay(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const timer = setTimeout(() => { signal?.removeEventListener("abort", stop); resolve(); }, ms);
    const stop = () => { clearTimeout(timer); reject(abortError()); };
    signal?.addEventListener("abort", stop, { once: true });
  });
}
const networkFailure = (error: unknown) => error instanceof ApiFailure && error.detail.kind === "network";

/**
 * Runs the answer saved at `expectedRevision` and waits until the job completes, returning it with its results. The
 * caller saves the answer first. A lost start is sent once more with the same operation, which the exam service treats
 * as the same run; a lost poll is polled again. Gives up after {@link CODE_RUN_LIMIT_MS}; the run itself may still
 * finish on the server.
 */
export async function runCode(target: CodeRunTarget, expectedRevision: number, options: RunCodeOptions = {}): Promise<CodingRunJob> {
  const { operationId = crypto.randomUUID(), signal, wait = delay, now = Date.now } = options;
  const started = now();
  let job: CodingRunJob;
  try { job = await startCodeRun(target, operationId, expectedRevision); }
  catch (error) {
    if (!networkFailure(error)) throw error;
    await wait(codeRunPollDelay(0), signal);
    job = await startCodeRun(target, operationId, expectedRevision);
  }
  const submissionId = job.submissionId;
  for (;;) {
    if (job.status === "Completed") return job;
    if (job.status === "InfrastructureFailed") throw new CodeRunFailed("infrastructure", submissionId);
    const elapsed = now() - started;
    if (elapsed >= CODE_RUN_LIMIT_MS) throw new CodeRunFailed("timeout", submissionId);
    await wait(Math.min(codeRunPollDelay(elapsed), CODE_RUN_LIMIT_MS - elapsed), signal);
    try { job = await getCodingJob(submissionId); }
    catch (error) { if (!networkFailure(error)) throw error; }
  }
}
