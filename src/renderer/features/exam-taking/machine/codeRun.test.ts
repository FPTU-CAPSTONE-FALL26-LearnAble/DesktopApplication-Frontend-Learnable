import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiFailure } from "@/api/client";
import type { CodingRunJob } from "@/api/coding";
import { parseCompilerErrors, runSavedCode, toCodeRunResult } from "./codeRun";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string }[] };
const wire = (name: string) => __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const data = (name: string) => JSON.parse(wire(name).response).data;
const created = data("coding-created");
const question = created.questions.find((q: { questionType: string }) => q.questionType === "Coding");
const examples: { input: string; expectedOutput: string }[] = question.coding.examples;
const job = (name: string) => data(name) as CodingRunJob;
afterEach(() => vi.unstubAllGlobals());

describe("results as the player shows them", () => {
  const sample = (index: number) => ({ index: index + 1, input: examples[index].input, expectedOutput: examples[index].expectedOutput });

  it("passes every example", () => {
    expect(toCodeRunResult(job("coding-job-accepted"), examples)).toEqual({ status: "compiled",
      tests: [{ ...sample(0), outcome: "passed", actualOutput: "3\n" }, { ...sample(1), outcome: "passed", actualOutput: "6\n" }] });
  });

  it("shows a wrong answer next to what was expected", () => {
    expect(toCodeRunResult(job("coding-job-wrong-answer"), examples)).toMatchObject({ status: "compiled",
      tests: [{ outcome: "passed" }, { ...sample(1), outcome: "failed", actualOutput: "-14\n" }] });
  });

  it("gives a runtime error its message and a time limit none", () => {
    const runtime = toCodeRunResult(job("coding-job-runtime-error"), examples);
    expect(runtime).toMatchObject({ tests: [{ outcome: "passed" }, { outcome: "runtimeError", actualOutput: "", message: "Segmentation fault (core dumped)" }] });
    const slow = toCodeRunResult(job("coding-job-time-limit"), examples);
    expect(slow).toEqual({ status: "compiled", tests: [0, 1].map(i => ({ ...sample(i), outcome: "timeLimitExceeded", actualOutput: "" })) });
  });

  it("turns a compile error into located errors once, however many examples repeat it", () => {
    expect(toCodeRunResult(job("coding-job-compile-error"), examples)).toEqual({ status: "compileError",
      errors: [{ line: 6, column: 30, message: "expected ';' before 'return'" }] });
  });

  it("refuses results that do not line up with the examples", () => {
    expect(() => toCodeRunResult(job("coding-job-accepted"), examples.slice(0, 1))).toThrow(ApiFailure);
    expect(() => toCodeRunResult(job("coding-job-running"), examples)).toThrow(ApiFailure);
  });

  it.each<[string, string | null, ReturnType<typeof parseCompilerErrors>]>([
    ["gcc with columns", "main.c: In function 'main':\nmain.c:4:5: error: unknown type name 'itn'\nmain.c:9:1: error: expected declaration or statement at end of input\n",
      [{ line: 4, column: 5, message: "unknown type name 'itn'" }, { line: 9, column: 1, message: "expected declaration or statement at end of input" }]],
    ["a line without a column", "main.c:3: error: stray '\\302' in program", [{ line: 3, message: "stray '\\302' in program" }]],
    ["a fatal error", "main.c:1:10: fatal error: stdoi.h: No such file or directory\ncompilation terminated.", [{ line: 1, column: 10, message: "stdoi.h: No such file or directory" }]],
    ["warnings and notes left out", "main.c:5:3: warning: unused variable 'x'\nmain.c:7:12: error: 'y' undeclared (first use in this function)\nmain.c:7:12: note: each undeclared identifier is reported only once",
      [{ line: 7, column: 12, message: "'y' undeclared (first use in this function)" }]],
    ["Windows line endings", "main.c:2:1: error: expected ';'\r\n", [{ line: 2, column: 1, message: "expected ';'" }]],
    ["a linker error with no line", "/usr/bin/ld: /tmp/main.o: in function `main':\nmain.c:(.text+0x1e): undefined reference to `prinf'\ncollect2: error: ld returned 1 exit status",
      [{ line: 1, message: "main.c:(.text+0x1e): undefined reference to `prinf'" }]],
    ["no output at all", null, [{ line: 1, message: "The program did not compile." }]],
  ])("reads compiler output: %s", (_name, output, errors) => {
    expect(parseCompilerErrors(output)).toEqual(errors);
  });
});

it("runs the saved answer and hands the player its results", async () => {
  const done = JSON.parse(wire("coding-job-wrong-answer").response);
  done.data.submissionId = data("code-run-accepted").submissionId;
  const bodies = [wire("code-run-accepted").response, JSON.stringify(done)];
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => new Response(bodies.shift())));
  const target = { attemptId: created.attemptId, questionId: question.attemptQuestionId };
  await expect(runSavedCode(target, 1, examples, { wait: async () => {}, now: () => 0 }))
    .resolves.toMatchObject({ status: "compiled", tests: [{ outcome: "passed" }, { outcome: "failed" }] });
});
