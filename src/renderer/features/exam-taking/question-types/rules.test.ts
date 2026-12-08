import { describe, expect, it } from "vitest";
import { ESSAY_TEXT_MAX } from "@shared/contracts/attempt";
import type { AnswerPayload, AttemptQuestion, AttemptQuestionType } from "@shared/domain/attempt";
import { isPayloadFor, rulesFor } from "./rules";

const A = "00000000-0000-4000-8000-00000000000a", B = "00000000-0000-4000-8000-00000000000b";
const OTHER = "00000000-0000-4000-8000-00000000000f";
const option = (optionId: string, position: number, label: string) => ({ optionId, position, label, content: label, audio: null });
const coding = {
  languageCode: "c-gcc", starterCode: "int main(){}", starterCodes: { "c-gcc": "int main(){}", "c-clang": "" },
  inputDescription: "Two numbers", outputDescription: "", constraints: "1 <= n", cpuSeconds: 1, wallSeconds: 2, memoryKb: 65_536,
  examples: [{ input: "1 2", expectedOutput: "3" }],
};
function question(questionType: AttemptQuestionType, extra: Partial<AttemptQuestion> = {}): AttemptQuestion {
  const choice = questionType === "Single" || questionType === "Multiple";
  return {
    attemptQuestionId: "q", questionType, position: 1, content: "Stem", maxWords: null, audio: null,
    options: choice ? [option(B, 2, "B"), option(A, 1, "A")] : [],
    ...(questionType === "Coding" ? { coding } : {}),
    ...(questionType === "Essay" ? { answerFormat: "Text" as const } : {}),
    ...extra,
  } as AttemptQuestion;
}
const single = question("Single"), multiple = question("Multiple"), code = question("Coding"), essay = question("Essay");

describe("which questions the player can answer", () => {
  it("answers choice and Essay questions, and Coding questions in C only", () => {
    expect([single, multiple, essay, code].map(q => rulesFor(q).supported(q))).toEqual([true, true, true, true]);
    const java = question("Coding", { coding: { ...coding, languageCode: "java-17" } });
    expect(rulesFor(java).supported(java)).toBe(false);
  });
});

describe("the player's view of a question", () => {
  it("orders a choice question's options by position", () => {
    expect(rulesFor(single).toExamQuestion(single)).toEqual({ id: "q", kind: "single", stem: "Stem",
      options: [{ id: A, letter: "A", text: "A" }, { id: B, letter: "B", text: "B" }] });
    expect(rulesFor(multiple).toExamQuestion(multiple).kind).toBe("multiple");
  });
  it("gives a Coding question its statement sections, limits and examples", () => {
    const view = rulesFor(code).toExamQuestion(code);
    expect(view).toMatchObject({ kind: "coding", options: [], coding: { samples: [{ input: "1 2", output: "3" }], starterCode: "int main(){}" } });
    expect(view.stem).toContain("**Input**\n\nTwo numbers");
    expect(view.stem).not.toContain("**Output**");
    expect(view.stem).toContain("**Constraints**\n\n1 <= n");
  });
  it("gives an Essay question its format and word limit", () => {
    const plantUml = question("Essay", { answerFormat: "PlantUml", maxWords: 50 });
    expect(rulesFor(plantUml).toExamQuestion(plantUml)).toMatchObject({ kind: "essay", essay: { format: "PlantUml", maxWords: 50 } });
    const noFormat = question("Essay", { answerFormat: null });
    expect(rulesFor(noFormat).toExamQuestion(noFormat).essay?.format).toBe("Text");
  });
});

describe("what a question can hold", () => {
  it.each([
    ["single, one own option", single, [A], true],
    ["single, two options", single, [A, B], false],
    ["single, another question's option", single, [OTHER], false],
    ["single, nothing", single, [], true],
    ["multiple, two own options", multiple, [A, B], true],
    ["multiple, a foreign option", multiple, [A, OTHER], false],
    ["choice, a program", single, { sourceCode: "x", languageCode: "c-gcc" }, false],
    ["coding, an allowed runtime", code, { sourceCode: "x", languageCode: "c-clang" }, true],
    ["coding, another runtime", code, { sourceCode: "x", languageCode: "py-3" }, false],
    ["coding, nothing yet", code, [], true],
    ["coding, a selection", code, [A], false],
    ["essay, a text at the limit", essay, { text: "x".repeat(ESSAY_TEXT_MAX) }, true],
    ["essay, a text over the limit", essay, { text: "x".repeat(ESSAY_TEXT_MAX + 1) }, false],
    ["essay, a program", essay, { sourceCode: "x", languageCode: "c-gcc" }, false],
  ] as const)("%s", (_name, q, value, expected) => {
    expect(rulesFor(q).acceptable(q, value)).toBe(expected);
  });
});

describe("saving and showing an answer", () => {
  it("builds each type's request body from a journal side", () => {
    expect(rulesFor(single).toPayload({ selectedOptionIds: [A] })).toEqual({ kind: "Single", selectedOptionIds: [A] });
    expect(rulesFor(multiple).toPayload({ selectedOptionIds: [A, B] })).toEqual({ kind: "Multiple", selectedOptionIds: [A, B] });
    expect(rulesFor(code).toPayload({ selectedOptionIds: [], code: { sourceCode: "x", languageCode: "c-gcc" } }))
      .toEqual({ kind: "Coding", sourceCode: "x", languageCode: "c-gcc" });
    expect(rulesFor(essay).toPayload({ selectedOptionIds: [], text: "hi" })).toEqual({ kind: "Essay", text: "hi" });
    expect(rulesFor(essay).toPayload({ selectedOptionIds: [] })).toEqual({ kind: "Essay", text: "" });
  });
  it("sends a Coding side with no program yet as an empty selection, as before", () => {
    expect(rulesFor(code).toPayload({ selectedOptionIds: [] })).toEqual({ kind: "Single", selectedOptionIds: [] });
  });
  it("reads only its own type's program or text from a saved answer", () => {
    const saved = { selectedOptionIds: null, text: "essay", sourceCode: "x", languageCode: "c-gcc" };
    expect(rulesFor(code).savedFields({ ...saved, kind: "Coding" })).toEqual({ code: { sourceCode: "x", languageCode: "c-gcc" } });
    expect(rulesFor(essay).savedFields({ ...saved, kind: "Essay" })).toEqual({ text: "essay" });
    expect(rulesFor(essay).savedFields({ ...saved, kind: "Essay", text: null })).toEqual({});
    expect(rulesFor(single).savedFields({ ...saved, kind: "Single" })).toEqual({});
  });
  it("gives the player one option, a selection, a program or a text", () => {
    expect(rulesFor(single).toPlayerAnswer([A])).toBe(A);
    expect(rulesFor(multiple).toPlayerAnswer([A, B])).toEqual([A, B]);
    expect(rulesFor(code).toPlayerAnswer({ sourceCode: "x", languageCode: "c-gcc" })).toBe("x");
    expect(rulesFor(essay).toPlayerAnswer({ text: "hi" })).toBe("hi");
  });
  it("clears to an empty selection, an emptied program in the last runtime, or an empty text", () => {
    expect(rulesFor(single).cleared(single, [A])).toEqual([]);
    expect(rulesFor(code).cleared(code, { sourceCode: "x", languageCode: "c-clang" })).toEqual({ sourceCode: "", languageCode: "c-clang" });
    expect(rulesFor(code).cleared(code, [])).toEqual({ sourceCode: "", languageCode: "c-gcc" });
    expect(rulesFor(essay).cleared(essay, { text: "hi" })).toEqual({ text: "" });
  });
  it("takes typed programs and texts only where they belong", () => {
    expect([single, multiple, code, essay].map(q => [rulesFor(q).takesCode, rulesFor(q).takesText]))
      .toEqual([[false, false], [false, false], [true, false], [false, true]]);
  });
  it("shows options to choose from in single and multiple choice only", () => {
    expect([single, multiple, code, essay].map(q => rulesFor(q).choosesOptions)).toEqual([true, true, false, false]);
  });
});

describe("whether a submitted answer fits its question", () => {
  it.each([
    ["single, own option", single, { kind: "Single", selectedOptionIds: [A] }, true],
    ["single, foreign option", single, { kind: "Single", selectedOptionIds: [OTHER] }, false],
    ["single, sent as multiple", single, { kind: "Multiple", selectedOptionIds: [A] }, false],
    ["coding, allowed runtime", code, { kind: "Coding", sourceCode: "", languageCode: "c-clang" }, true],
    ["coding, another runtime", code, { kind: "Coding", sourceCode: "", languageCode: "py-3" }, false],
    ["essay", essay, { kind: "Essay", text: "" }, true],
    ["essay, sent as single", essay, { kind: "Single", selectedOptionIds: [] }, false],
  ] satisfies [string, AttemptQuestion, AnswerPayload, boolean][])("%s", (_name, q, answer, expected) => {
    expect(rulesFor(q).payloadFits(q, answer)).toBe(expected);
    expect(isPayloadFor(q, answer)).toBe(answer.kind === q.questionType);
  });
});
