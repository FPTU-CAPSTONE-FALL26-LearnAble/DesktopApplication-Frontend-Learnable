import { describe, expect, it } from "vitest";
import type { ExamQuestion } from "@shared/domain/exam";
import { playerRulesFor } from "./player";

const options = [{ id: "a", letter: "A", text: "Alpha" }, { id: "b", letter: "B", text: "Beta" }];
const legacy: ExamQuestion = { id: "l", stem: "Legacy", options };
const single: ExamQuestion = { id: "s", kind: "single", stem: "Pick one", options };
const multiple: ExamQuestion = { id: "m", kind: "multiple", stem: "Pick some", options };
const coding: ExamQuestion = { id: "c", kind: "coding", stem: "Write it", options: [], coding: { samples: [{ input: "1", output: "2" }], starterCode: "int main(){}" } };
const essay: ExamQuestion = { id: "e", kind: "essay", stem: "Discuss.", options: [], essay: { format: "Text", maxWords: 200 } };
const plantUml: ExamQuestion = { id: "p", kind: "essay", stem: "Draw it.", options: [], essay: { format: "PlantUml", maxWords: null } };

describe("the shared player's question", () => {
  it("treats a question with no kind as single choice", () => {
    expect(playerRulesFor(legacy).toPlayerQuestion(legacy)).toEqual(playerRulesFor(single).toPlayerQuestion({ ...legacy, kind: "single" }));
    expect(playerRulesFor(legacy).toPlayerQuestion(legacy)).toMatchObject({ kind: "single", title: "Multiple choice" });
  });
  it("maps choice questions to single and multi with their options", () => {
    expect(playerRulesFor(multiple).toPlayerQuestion(multiple)).toEqual({ id: "m", kind: "multi", title: "Multiple response",
      prompt: "Pick some", stemLang: undefined, options: [{ id: "a", text: "Alpha" }, { id: "b", text: "Beta" }] });
  });
  it("gives a Coding question the C editor, its samples and starter program", () => {
    expect(playerRulesFor(coding).toPlayerQuestion(coding)).toMatchObject({ kind: "coding", title: "Coding (C)",
      coding: { language: "c", samples: [{ input: "1", output: "2" }], starterCode: "int main(){}" } });
  });
  it("reads an Essay question's word limit with its prompt, and opens a PlantUML question in the PlantUML workspace", () => {
    expect(playerRulesFor(essay).toPlayerQuestion(essay)).toMatchObject({ kind: "essay", title: "Essay", prompt: "Discuss. Word limit: 200 words.",
      essay: { format: "Text" } });
    expect(playerRulesFor(plantUml).toPlayerQuestion(plantUml)).toMatchObject({ kind: "essay", title: "PlantUML", prompt: "Draw it.",
      essay: { format: "PlantUml" } });
  });
});

describe("player answers", () => {
  it.each([
    ["single, own option", single, "a", true],
    ["single, foreign option", single, "z", false],
    ["single, a selection", single, ["a"], false],
    ["multiple, distinct own options", multiple, ["b", "a"], true],
    ["multiple, a repeated option", multiple, ["a", "a"], false],
    ["multiple, a foreign option", multiple, ["a", "z"], false],
    ["multiple, one option as a string", multiple, "a", false],
    ["coding, a program", coding, "int x;", true],
    ["coding, a selection", coding, ["a"], false],
    ["essay, a text", essay, "", true],
    ["essay, a number", essay, 3, false],
  ] as const)("%s", (_name, question, value, expected) => {
    expect(playerRulesFor(question).validAnswer(question, value)).toBe(expected);
  });
  it("hands back an option, a selection, a program or a text", () => {
    expect(playerRulesFor(single).toExamAnswer("s", "a")).toEqual({ questionId: "s", optionId: "a" });
    expect(playerRulesFor(multiple).toExamAnswer("m", ["a"])).toEqual({ questionId: "m", optionIds: ["a"] });
    expect(playerRulesFor(coding).toExamAnswer("c", "x")).toEqual({ questionId: "c", code: "x" });
    expect(playerRulesFor(essay).toExamAnswer("e", "x")).toEqual({ questionId: "e", text: "x" });
  });
});

describe("typing and gestures", () => {
  it("types programs and texts, and lets gestures choose options only on choice questions", () => {
    expect([legacy, single, multiple, coding, essay].map(q => [playerRulesFor(q).typed, playerRulesFor(q).gestureSelection]))
      .toEqual([[null, "single"], [null, "single"], [null, "multiple"], ["code", null], ["text", null]]);
  });
});
