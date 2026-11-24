import { describe, expect, it } from "vitest";
import type { ExamQuestion } from "@shared/domain/exam";
import { adaptExamAnswers, adaptExamQuestions, ExamPlayerDataError, toExamAnswer } from "./assessmentPlayer";

const question: ExamQuestion = {
  id: "question/server-17", stem: "Choose a response", stemLang: "vi",
  options: [{ id: "opaque-A", letter: "A", text: "Identical label" }, { id: "opaque-B", letter: "B", text: "Identical label" }],
};

describe("live exam player adapter", () => {
  it("preserves question IDs, language, stems and option IDs without using option letters", () => {
    expect(adaptExamQuestions([question])).toEqual([{
      id: question.id, kind: "single", title: "Multiple choice", prompt: question.stem, stemLang: "vi",
      options: [{ id: "opaque-A", text: "Identical label" }, { id: "opaque-B", text: "Identical label" }],
    }]);
  });

  it("restores exact IDs and ignores answers from other question sets", () => {
    expect(adaptExamAnswers([question], { [question.id]: "opaque-B", oldQuestion: ["invalid but unrelated"] })).toEqual({ [question.id]: "opaque-B" });
    expect(adaptExamAnswers([question], {})).toEqual({});
  });

  it("maps a player selection to the existing saveAnswer body without altering IDs", () => {
    expect(toExamAnswer([question], question.id, "opaque-B")).toEqual({ questionId: question.id, optionId: "opaque-B" });
    const unusual = { ...question, id: " q ", options: [{ ...question.options[0], id: " id " }, question.options[1]] };
    expect(adaptExamQuestions([unusual])[0].id).toBe(" q ");
    expect(toExamAnswer([unusual], " q ", " id ")).toEqual({ questionId: " q ", optionId: " id " });
  });

  it.each(["Identical label", "A", "", "unknown", ["opaque-A"], null, undefined].map((value) => ({ value })))("rejects an invalid restored current answer: $value", ({ value }) => {
    expect(() => adaptExamAnswers([question], { [question.id]: value })).toThrow(ExamPlayerDataError);
  });

  it("refuses mapping a clear and unknown question IDs rather than inventing a payload", () => {
    expect(() => toExamAnswer([question], question.id, undefined)).toThrow(/Clearing an answer/);
    expect(() => toExamAnswer([question], "oldQuestion", "opaque-A")).toThrow(ExamPlayerDataError);
    expect(() => toExamAnswer([question], question.id, "Identical label")).toThrow(ExamPlayerDataError);
    expect(() => toExamAnswer([question], question.id, ["opaque-A"])).toThrow(ExamPlayerDataError);
  });

  it.each([
    [], null,
    [{ ...question, kind: "essay" }],
    [{ ...question, id: " " }],
    [{ ...question, stem: "" }],
    [{ ...question, options: [] }],
    [{ ...question, options: [question.options[0]] }],
    [{ ...question, options: [question.options[0], question.options[0]] }],
    [{ ...question, options: [{ ...question.options[0], id: "" }, question.options[1]] }],
    [{ ...question, options: [{ ...question.options[0], text: " " }, question.options[1]] }],
    [question, question],
  ].map((input) => ({ input })))("rejects malformed or unsupported question data: $input", ({ input }) => {
    expect(() => adaptExamQuestions(input)).toThrow(ExamPlayerDataError);
  });

  it("maps a multiple-response question to the synced pattern and accepts only a distinct subset of its options", () => {
    const multiple: ExamQuestion = { ...question, kind: "multiple" };
    expect(adaptExamQuestions([multiple])[0]).toMatchObject({ kind: "multi", title: "Multiple response" });
    expect(adaptExamAnswers([multiple], { [multiple.id]: ["opaque-B", "opaque-A"] })).toEqual({ [multiple.id]: ["opaque-B", "opaque-A"] });
    expect(toExamAnswer([multiple], multiple.id, [])).toEqual({ questionId: multiple.id, optionIds: [] });
    for (const value of ["opaque-A", ["opaque-A", "opaque-A"], ["unknown"]]) {
      expect(() => adaptExamAnswers([multiple], { [multiple.id]: value })).toThrow(ExamPlayerDataError);
      expect(() => toExamAnswer([multiple], multiple.id, value)).toThrow(ExamPlayerDataError);
    }
    expect(() => adaptExamQuestions([{ ...question, kind: "essay" }])).toThrow(ExamPlayerDataError);
  });
});

describe("live exam player adapter: C Coding", () => {
  const program: ExamQuestion = { id: "coding-1", kind: "coding", stem: "Print a + b.", options: [],
    coding: { samples: [{ input: "1 2", output: "3" }], starterCode: "int main(void) {}" } };

  it("shows a Coding question as a C workspace with its examples and starter program", () => {
    expect(adaptExamQuestions([program])).toEqual([{ id: "coding-1", kind: "coding", title: "Coding (C)", prompt: "Print a + b.",
      stemLang: undefined, coding: { language: "c", samples: [{ input: "1 2", output: "3" }], starterCode: "int main(void) {}" } }]);
  });

  it("holds a program as the answer and refuses a selection", () => {
    expect(adaptExamAnswers([program], { [program.id]: "int main(void) { return 0; }" })).toEqual({ [program.id]: "int main(void) { return 0; }" });
    expect(toExamAnswer([program], program.id, "x")).toEqual({ questionId: program.id, code: "x" });
    expect(() => toExamAnswer([program], program.id, ["x"])).toThrow(ExamPlayerDataError);
  });

  it("refuses a Coding question with options or without its examples", () => {
    expect(() => adaptExamQuestions([{ ...program, options: question.options }])).toThrow(ExamPlayerDataError);
    expect(() => adaptExamQuestions([{ ...program, coding: undefined }])).toThrow(ExamPlayerDataError);
  });
});

describe("essay questions", () => {
  const essay: ExamQuestion = { id: "essay-1", kind: "essay", stem: "Explain caching.", options: [], essay: { format: "Text", maxWords: 300 } };
  const uml: ExamQuestion = { id: "uml-1", kind: "essay", stem: "Draw the classes.", options: [], essay: { format: "PlantUml", maxWords: null } };

  it("maps Text and PlantUML essays with their titles, and reads the limit or hint with the question (T8)", () => {
    expect(adaptExamQuestions([essay, uml])).toEqual([
      { id: "essay-1", kind: "essay", title: "Essay", prompt: "Explain caching. Word limit: 300 words.", stemLang: undefined },
      { id: "uml-1", kind: "essay", title: "PlantUML", prompt: "Draw the classes. Write your PlantUML code in the field below. It is not drawn.", stemLang: undefined },
    ]);
  });

  it("restores text exactly and maps it to an essay answer", () => {
    expect(adaptExamAnswers([essay], { "essay-1": "  as typed " })).toEqual({ "essay-1": "  as typed " });
    expect(() => adaptExamAnswers([essay], { "essay-1": ["x"] })).toThrow(ExamPlayerDataError);
    expect(toExamAnswer([essay], "essay-1", "text")).toEqual({ questionId: "essay-1", text: "text" });
  });

  it("refuses an essay with options or without its format", () => {
    expect(() => adaptExamQuestions([{ ...essay, options: question.options }])).toThrow(ExamPlayerDataError);
    expect(() => adaptExamQuestions([{ ...essay, essay: undefined }])).toThrow(ExamPlayerDataError);
  });
});
