import { useEffect, useRef } from "react";
import type { PlayerNavigation } from "@/shared/ui/patterns/exam/assessment-player-types";
import { cues, type CueName } from "@/lib/audio/cues";
import type { AnswersStatus } from "../answers/status";
import type { BackendSubmissionState } from "../submission/openBackendSubmission";

type Phase = BackendSubmissionState["phase"];

const BUSY: readonly Phase[] = ["preparing", "submitting", "reconciling"];
const FAILED_SAVE: readonly AnswersStatus[] = ["storage-error", "recovery-required"];

/** The tone for moving between two places in the player, or null when it did not move. */
export function navigationCue(from: PlayerNavigation, to: PlayerNavigation, questionIds: readonly string[]): CueName | null {
  if (from.view === to.view && from.questionId === to.questionId) return null;
  const place = (n: PlayerNavigation) =>
    n.view === "contents" ? -1 : n.view === "review" ? questionIds.length : questionIds.indexOf(n.questionId ?? "");
  return place(to) < place(from) ? "previous" : "next";
}

/** The tone for a change of save status, or null. Loading the saved answers at the start makes no sound. */
export function saveCue(from: AnswersStatus, to: AnswersStatus): CueName | null {
  if (from === to) return null;
  if (to === "offline" || FAILED_SAVE.includes(to)) return "error";
  if (from === "offline") return "online";
  if (from === "saving" && to === "saved") return "saved";
  return null;
}

/**
 * The tones that follow what the exam screen does, whichever way it was done (mouse, keyboard, shortcut or gesture):
 * moving between questions, flags, saving, the connection, and the submission. The spoken messages are unchanged; these
 * only add a tone. Answer choices play theirs where the choice is made.
 */
export function useActionCues({ navigation, questionIds, flagged, answersStatus, submissionPhase, audioOutputDeviceId }: {
  navigation: PlayerNavigation;
  questionIds: readonly string[];
  flagged: readonly string[];
  answersStatus: AnswersStatus;
  submissionPhase: Phase;
  audioOutputDeviceId: string | null | undefined;
}): void {
  useEffect(() => {
    if (audioOutputDeviceId) void cues.setOutputDevice(audioOutputDeviceId);
  }, [audioOutputDeviceId]);

  const lastNavigation = useRef(navigation);
  useEffect(() => {
    const cue = navigationCue(lastNavigation.current, navigation, questionIds);
    lastNavigation.current = navigation;
    if (cue) cues.play(cue);
  }, [navigation, questionIds]);

  const lastFlagged = useRef(flagged.length);
  useEffect(() => {
    if (flagged.length !== lastFlagged.current) cues.play(flagged.length > lastFlagged.current ? "flag" : "unflag");
    lastFlagged.current = flagged.length;
  }, [flagged]);

  const lastStatus = useRef(answersStatus);
  // Opening the attempt passes through "saving" on its own; its first "saved" is not something the student did.
  const settled = useRef(answersStatus === "saved");
  useEffect(() => {
    const cue = saveCue(lastStatus.current, answersStatus);
    lastStatus.current = answersStatus;
    const first = !settled.current;
    if (answersStatus === "saved") settled.current = true;
    if (cue && !(first && cue === "saved")) cues.play(cue);
  }, [answersStatus]);

  const submitting = useRef<ReturnType<typeof cues.startLoading> | null>(null);
  useEffect(() => {
    if (BUSY.includes(submissionPhase)) {
      submitting.current ??= cues.startLoading();
      return;
    }
    const done = submitting.current;
    submitting.current = null;
    if (submissionPhase === "submitted") {
      done?.("silent");
      if (done) cues.play("submitted");
    } else if (submissionPhase === "recovery-required" || submissionPhase === "storage-error") done?.("error");
    else done?.("silent");
  }, [submissionPhase]);
  useEffect(() => () => submitting.current?.("silent"), []);
}

/** Soft ticks while the attempt is being opened, if that takes a while; the error tone when it cannot be. */
export function useLoadingCue(status: "loading" | "error" | "ready"): void {
  const done = useRef<ReturnType<typeof cues.startLoading> | null>(null);
  useEffect(() => {
    if (status === "loading") {
      done.current ??= cues.startLoading();
      return;
    }
    done.current?.(status === "error" ? "error" : "ready");
    done.current = null;
  }, [status]);
  useEffect(() => () => done.current?.("silent"), []);
}
