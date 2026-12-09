/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { describe, expect, it } from "vitest";
import { toQuestionRanges } from "../question-ranges";
import { en } from "@/shared/strings/en";
import { viVN } from "@/shared/strings/vi-VN";

describe("toQuestionRanges", () => {
  it("collapses consecutive numbers into runs", () => {
    expect(toQuestionRanges([3, 7, 15, 16, 17, 18, 40])).toEqual([[3, 3], [7, 7], [15, 18], [40, 40]]);
  });

  it("ignores order and duplicates", () => {
    expect(toQuestionRanges([5, 4, 4, 1])).toEqual([[1, 1], [4, 5]]);
    expect(toQuestionRanges([])).toEqual([]);
  });
});

describe("review summary copy", () => {
  it("reads ranges as a sentence in English", () => {
    const t = en.exam.player;
    expect(t.reviewNotAttempted(toQuestionRanges([3, 7, 15, 16, 17]))).toBe("Not attempted: questions 3, 7 and 15 to 17.");
    expect(t.reviewNotAttempted(toQuestionRanges(Array.from({ length: 50 }, (_, i) => i + 1)))).toBe("Not attempted: questions 1 to 50.");
    expect(t.reviewFlagged(toQuestionRanges([5]))).toBe("Flagged: question 5.");
    expect(t.reviewNotAttempted(toQuestionRanges([1, 2, 4, 5, 6]))).toBe("Not attempted: questions 1, 2 and 4 to 6.");
    expect(t.reviewFlagged([])).toBe("No questions are flagged.");
  });

  it("reads ranges as a sentence in Vietnamese", () => {
    expect(viVN.exam.player.reviewNotAttempted(toQuestionRanges([3, 15, 16, 17]))).toBe("Chưa làm: câu 3 và 15 đến 17.");
  });
});

describe("briefing copy", () => {
  it("counts question types in English", () => {
    const t = en.exam.player;
    expect(t.briefingQuestions(1, [{ title: "Multiple choice", count: 1 }])).toBe("This exam has 1 question, all multiple choice.");
    expect(t.briefingQuestions(3, [{ title: "Multiple choice", count: 2 }, { title: "True / false", count: 1 }]))
      .toBe("This exam has 3 questions: 2 multiple choice and 1 true / false.");
  });

  it("counts question types in Vietnamese", () => {
    expect(viVN.exam.player.briefingQuestions(2, [{ title: "Trắc nghiệm", count: 2 }])).toBe("Bài thi có 2 câu, tất cả là trắc nghiệm.");
  });
});

describe("briefing type names", () => {
  it("keeps names with inner capitals as written", () => {
    expect(en.exam.player.briefingQuestions(2, [{ title: "Multiple choice", count: 1 }, { title: "PlantUML", count: 1 }]))
      .toBe("This exam has 2 questions: 1 multiple choice and 1 PlantUML.");
  });
});
