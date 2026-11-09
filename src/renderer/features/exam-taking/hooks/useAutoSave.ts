import { useEffect, useRef, useState } from "react";
import { AutosaveQueue, type AutosaveStatus } from "@/lib/autosave/queue";
import { saveAnswer } from "@/api/exam";
import type { LegacyRecoveryQuestion } from "@/lib/autosave/answerStorage";

export function useAutoSave(sessionId: string, candidateId: string, demoSession = false) {
  const scope = JSON.stringify([candidateId, sessionId]);
  const [generation, setGeneration] = useState(0);
  const [state, setState] = useState({ scope, answers: {} as Record<string, string>, saveState: "saving" as AutosaveStatus, rehydrated: false, error: null as Error | null });
  const queueRef = useRef<{ scope: string; queue: AutosaveQueue } | null>(null);
  useEffect(() => {
    let active = true;
    setState({ scope, answers: {}, saveState: "saving", rehydrated: false, error: null });
    const queue = new AutosaveQueue({
      sessionId, candidateId,
      flush: (answer) => saveAnswer(sessionId, answer, demoSession),
      onStatus: (saveState) => { if (active) setState((s) => ({ ...s, saveState })); },
      onStorageError: (error) => { if (active) setState((s) => ({ ...s, error })); },
    });
    queueRef.current = { scope, queue };
    void queue.init().then((answers) => {
      if (active) setState((s) => ({ ...s, answers, rehydrated: true }));
    }, (cause: unknown) => {
      if (active) setState((s) => ({ ...s, saveState: "error", error: cause instanceof Error ? cause : new Error("Local answer recovery failed.") }));
    });
    return () => { active = false; queue.dispose(); if (queueRef.current?.queue === queue) queueRef.current = null; };
  }, [scope, sessionId, candidateId, generation, demoSession]);
  const current = state.scope === scope ? state : { scope, answers: {}, saveState: "saving" as const, rehydrated: false, error: null };
  const queue = () => {
    const entry = queueRef.current;
    if (entry?.scope !== scope) throw new Error("Attempt storage is not ready.");
    return entry.queue;
  };
  return {
    ...current,
    setAnswer(questionId: string, optionId: string) {
      if (!current.rehydrated || current.error) return;
      const target = queue();
      setState((s) => ({ ...s, answers: { ...s.answers, [questionId]: optionId }, saveState: "saving" }));
      void target.enqueue(questionId, optionId).catch(() => {});
    },
    waitForSaved: () => queue().waitForSaved(),
    recoverLegacy: async (questions: readonly LegacyRecoveryQuestion[]) => {
      const target = queue();
      try {
        await target.recoverLegacy(questions);
        if (queueRef.current?.queue === target) setGeneration((value) => value + 1);
      } catch (cause) {
        if (queueRef.current?.queue === target) setState((s) => ({ ...s, error: cause instanceof Error ? cause : new Error("Earlier answer recovery failed.") }));
        throw cause;
      }
    },
    retry: async () => {
      if (!current.rehydrated) { setGeneration((value) => value + 1); return; }
      await queue().retry();
    },
  };
}
