import { useEffect, useRef } from "react";
import type { Answers, PlayerNavigation, PlayerQuestion } from "@/shared/ui/patterns/exam/assessment-player-types";
import { cues } from "@/lib/audio/cues";
import { navigationCue, playChoiceCue } from "@/features/exam-taking";

/** Choice questions answer with option ids; essays and code answer with typed text, which plays no tone. */
const CHOICE_KINDS: readonly PlayerQuestion["kind"][] = ["single", "multi"];

/**
 * The exam's action tones for a demo route that keeps its own answers, flags and navigation: the same tones the live
 * attempt plays (useActionCues), from the demo's state. Clearing everything at once (submit, start over) is silent;
 * `submitted` plays the submit tone.
 */
export function useDemoCues({ questions, answers, flagged, navigation }: {
  questions: readonly PlayerQuestion[];
  answers: Answers;
  flagged: readonly string[];
  navigation: PlayerNavigation;
}) {
  const lastNavigation = useRef(navigation);
  useEffect(() => {
    const cue = navigationCue(lastNavigation.current, navigation, questions.map(q => q.id));
    lastNavigation.current = navigation;
    if (cue) cues.play(cue);
  }, [navigation, questions]);

  const lastFlagged = useRef(flagged);
  const lastAnswers = useRef(answers);
  useEffect(() => {
    const before = lastFlagged.current;
    lastFlagged.current = flagged;
    // Submit and Start over empty the answers and the flags together: no unflag tone for that.
    const reset = flagged.length === 0 && answers !== lastAnswers.current && Object.keys(answers).length === 0;
    if (reset || Math.abs(flagged.length - before.length) !== 1) return;
    cues.play(flagged.length > before.length ? "flag" : "unflag");
  }, [flagged, answers]);

  useEffect(() => {
    const before = lastAnswers.current;
    lastAnswers.current = answers;
    const changed = questions.filter(q => CHOICE_KINDS.includes(q.kind) && answers[q.id] !== before[q.id]);
    if (changed.length !== 1) return;
    const question = changed[0]!;
    const optionIds = (question.options ?? []).map(option => typeof option === "string" ? option : option.id);
    playChoiceCue(optionIds, before[question.id], answers[question.id]);
  }, [answers, questions]);

  return {
    submitted: () => cues.play("submitted"),
  };
}

/** Wraps a slow demo step (a code run) so it ticks while under way, then plays ready or the error tone. */
export function whileLoading<A extends unknown[], R>(run: (...args: A) => Promise<R>) {
  return async (...args: A): Promise<R> => {
    const done = cues.startLoading();
    try {
      const result = await run(...args);
      done("ready");
      return result;
    } catch (error) {
      done("error");
      throw error;
    }
  };
}
