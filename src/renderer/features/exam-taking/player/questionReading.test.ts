import { expect, it } from "vitest";
import type { AttemptQuestion, AttemptSnapshot } from "@shared/domain/attempt";
import { examPlayer } from "@/strings";
import { LEAD_IN_KEY, plainText, questionText, readingPlan } from "./questionReading";

const link = { url: "https://bucket.example/q.wav", expiresAt: "2099-01-01T00:00:00Z" };
const question = (id: string, position: number, extra: Partial<AttemptQuestion> = {}) => ({
  attemptQuestionId: id, questionType: "Single", position, content: `**${id}** text`, maxWords: null, audio: link,
  options: [
    { optionId: `${id}-b`, position: 2, label: "B", content: "`stack`", audio: null },
    { optionId: `${id}-a`, position: 1, label: "A", content: "heap", audio: link },
  ],
  ...extra,
}) as AttemptQuestion;

const snapshot = (questions: AttemptQuestion[]) => ({ attemptId: "a", questions }) as unknown as AttemptSnapshot;

it("numbers the question by position, counts its options and reads them in order", () => {
  const second = question("q2", 5);
  const plan = readingPlan(snapshot([second, question("q1", 1), question("q3", 9)]), second);
  expect(plan.steps).toEqual([
    { kind: "say", key: LEAD_IN_KEY, text: examPlayer.readingIntro(2, 3, examPlayer.readingKindSingle, 2), section: 0 },
    { kind: "clip", key: "question", fallback: "q2 text", section: 0 },
    { kind: "say", key: LEAD_IN_KEY, text: examPlayer.readingOption("A"), section: 1 },
    { kind: "clip", key: "q2-a", optionId: "q2-a", fallback: "heap", section: 1 },
    { kind: "say", key: "q2-b", text: `${examPlayer.readingOption("B")} stack`, section: 2 },
  ]);
  expect(plan.options).toEqual([{ optionId: "q2-a", label: "A" }, { optionId: "q2-b", label: "B" }]);
  expect(plan.end).toBe(examPlayer.readingEnd(2));
  expect(plan.steps[0]).toMatchObject({ text: "Question 2 of 3. Multiple choice, choose one, 2 options." });
});

it("says the kind of a multiple-response question, and gives an essay no option count", () => {
  const multiple = question("m", 1, { questionType: "Multiple" });
  expect(readingPlan(snapshot([multiple]), multiple).steps[0]).toMatchObject({
    text: "Question 1 of 1. Multiple response, choose all that apply, 2 options.",
  });
  const essay = question("e", 1, { questionType: "Essay", options: [], audio: null, answerFormat: "PlantUml" });
  const plan = readingPlan(snapshot([essay]), essay);
  expect(plan.steps).toEqual([
    { kind: "say", key: LEAD_IN_KEY, text: "Question 1 of 1. PlantUML.", section: 0 },
    { kind: "say", key: "question", text: "e text", section: 0 },
  ]);
});

it("drops Markdown marks a voice would read as symbols", () => {
  expect(plainText("# Title\n- **bold** and `code` and [link](https://x.y)\n```c\nint x;\n```")).toBe(
    "Title bold and code and link int x;",
  );
});

it("reads a coding question's whole problem and each sample, not only its first paragraph", () => {
  const coding = {
    attemptQuestionId: "c1", questionType: "Coding", position: 1, content: "Add two **numbers**.", maxWords: null, audio: null, options: [],
    coding: {
      languageCode: "c-gcc", starterCode: "", starterCodes: {}, inputDescription: "Two integers.", outputDescription: "Their sum.",
      constraints: "", cpuSeconds: 1, wallSeconds: 2, memoryKb: 65536, examples: [{ input: "1 2\n", expectedOutput: "3\n" }],
    },
  } as unknown as AttemptQuestion;
  expect(questionText(coding)).toBe(
    `Add two numbers. ${examPlayer.codingInput} Two integers. ${examPlayer.codingOutput} Their sum. ${examPlayer.codingLimits(1, 65536)} `
    + "Sample 1. Input: 1 2. Output: 3.");
});

it("says the question is answered in the lead-in once it has an answer", () => {
  const single = question("s", 4);
  const plan = readingPlan(snapshot([question("q1", 1), question("q2", 2), question("q3", 3), single]), single, { answered: true });
  expect(plan.steps[0]).toMatchObject({ text: "Question 4 of 4, answered. Multiple choice, choose one, 2 options." });
  expect(readingPlan(snapshot([single]), single, { answered: false }).steps[0]).toMatchObject({
    text: "Question 1 of 1. Multiple choice, choose one, 2 options.",
  });
});
