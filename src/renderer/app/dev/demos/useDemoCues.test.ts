import { afterEach, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import type { Answers, PlayerNavigation, PlayerQuestion } from "@/shared/ui/patterns/exam/assessment-player-types";
import { cues } from "@/lib/audio/cues";
import { useDemoCues } from "./useDemoCues";

afterEach(() => vi.restoreAllMocks());

const questions = [
  { id: "q1", kind: "single" },
  { id: "q2", kind: "multi" },
  { id: "q3", kind: "coding" },
] as PlayerQuestion[];
const nav: PlayerNavigation = { questionId: "q1", view: "question", filter: "all" };

it("plays the exam's tones from a demo's own state, and none for typing or clearing everything", () => {
  const play = vi.spyOn(cues, "play");
  type Props = { answers: Answers; flagged: string[] };
  const { rerender } = renderHook(({ answers, flagged }: Props) => useDemoCues({ questions, answers, flagged, navigation: nav }),
    { initialProps: { answers: {}, flagged: [] } as Props });
  expect(play).not.toHaveBeenCalled();

  rerender({ answers: { q1: "a" }, flagged: [] });
  expect(play).toHaveBeenLastCalledWith("select");
  rerender({ answers: { q1: "a", q2: ["x", "y"] }, flagged: [] });
  expect(play).toHaveBeenLastCalledWith("select");
  const answers = { q1: "a", q2: ["x"] };
  rerender({ answers, flagged: [] });
  expect(play).toHaveBeenLastCalledWith("deselect");
  rerender({ answers, flagged: ["q1"] });
  expect(play).toHaveBeenLastCalledWith("flag");

  play.mockClear();
  rerender({ answers: { ...answers, q3: "int main" }, flagged: ["q1"] });
  rerender({ answers: {}, flagged: [] });
  expect(play).not.toHaveBeenCalled();
});
