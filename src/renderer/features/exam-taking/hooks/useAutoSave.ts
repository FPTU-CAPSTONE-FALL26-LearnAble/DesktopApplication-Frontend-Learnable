import { useEffect, useRef, useState } from "react";
import { AutosaveQueue, type AutosaveStatus } from "@/lib/autosave/queue";
import { saveAnswer } from "@/api/exam";

/**
 * FR-06: nối UI với hàng đợi IndexedDB. Trả về đáp án đã rehydrate (NFR-09),
 * setter ghi-máy-trước, và trạng thái lưu cho <SaveStatus/>.
 */
export function useAutoSave(sessionId: string) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [saveState, setSaveState] = useState<AutosaveStatus>("saved");
  const [rehydrated, setRehydrated] = useState(false);
  const queueRef = useRef<AutosaveQueue | null>(null);

  useEffect(() => {
    const queue = new AutosaveQueue({
      sessionId,
      flush: (answer) => saveAnswer(sessionId, answer),
      onStatus: setSaveState,
    });
    queueRef.current = queue;
    let cancelled = false;
    queue.init().then((saved) => {
      if (cancelled) return;
      setAnswers(saved);
      setRehydrated(true);
    });
    return () => {
      cancelled = true;
      queue.dispose();
      queueRef.current = null;
    };
  }, [sessionId]);

  const setAnswer = (questionId: string, optionId: string): void => {
    setAnswers((a) => ({ ...a, [questionId]: optionId }));
    queueRef.current?.enqueue(questionId, optionId);
  };

  return { answers, setAnswer, saveState, rehydrated };
}
