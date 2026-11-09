import { useEffect, useRef, useState } from "react";
import { getExamSession, submitExam } from "@/api/exam";
import { ApiFailure } from "@/api/client";
import { SubmissionController, type SubmissionState } from "../machine/submissionController";
import { createAttemptStorage, createProtectedAttemptStorage, emptyAttempt, type SubmissionReceipt } from "../persistence/attemptStorage";

export function useSubmission(sessionId: string, candidateId: string, ready: boolean, saveAll: () => Promise<void>, onSubmitted: (receipt: SubmissionReceipt) => void, authoritativeDeadline?: number, demoSession = false) {
  const latest = useRef({ saveAll, onSubmitted, ready });
  latest.current = { saveAll, onSubmitted, ready };
  const ref = useRef<SubmissionController | null>(null);
  const [state, setState] = useState<SubmissionState>({ phase: "loading", record: emptyAttempt(), error: null });
  const expired = useRef(false);
  const canOpenJournal = ready || authoritativeDeadline !== undefined;
  useEffect(() => {
    if (!canOpenJournal) return;
    const controller = new SubmissionController({
      requireCurrentStatus: authoritativeDeadline !== undefined,
      storage: authoritativeDeadline === undefined ? createAttemptStorage(candidateId, sessionId)
        : createProtectedAttemptStorage(candidateId, sessionId),
      saveAll: async () => {
        if (!latest.current.ready) throw new Error("Answers are still opening");
        await latest.current.saveAll();
      },
      getStatus: async () => {
        try {
          const session = await getExamSession(sessionId, demoSession);
          if (session.sessionId !== sessionId || (authoritativeDeadline !== undefined && Date.parse(session.endsAt) !== authoritativeDeadline)) {
            throw new ApiFailure({ kind: "parse" });
          }
          return session.submission ?? { status: "unknown" };
        }
        catch (cause) {
          // A recovered, unsent attempt can continue offline; pending POSTs still cannot.
          if (cause instanceof ApiFailure && cause.detail.kind === "network") return { status: "unknown" };
          throw cause;
        }
      },
      submit: (intentId) => submitExam(sessionId, intentId, demoSession),
      onChange: setState,
      onSubmitted: (receipt) => latest.current.onSubmitted(receipt),
    });
    ref.current = controller;
    if (expired.current) void controller.requestSubmit(true);
    void controller.init();
    const online = () => { if (!controller.canEdit) void controller.retry(); };
    window.addEventListener("online", online);
    return () => { controller.dispose(); window.removeEventListener("online", online); if (ref.current === controller) ref.current = null; };
  }, [sessionId, candidateId, canOpenJournal, authoritativeDeadline, demoSession]);
  return {
    ...state,
    canEdit: () => !expired.current && (ref.current?.canEdit ?? false),
    submit: () => ref.current?.requestSubmit(),
    expire: () => { expired.current = true; return ref.current?.requestSubmit(true); },
    retry: () => ref.current?.retry(),
    navigate: (navigation: SubmissionState["record"]["navigation"]) => ref.current?.updatePosition(navigation),
    toggleFlag: (id: string) => ref.current?.toggleFlag(id),
  };
}
