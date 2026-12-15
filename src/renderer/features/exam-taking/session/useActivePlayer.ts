import { useCallback, useEffect, useRef, useState } from "react";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import type { LockdownState } from "@shared/contracts/lockdown";
import type { DeviceResult } from "@shared/domain/devices";
import type { OptionsView, PlayerSetting } from "@/shared/ui/patterns/exam/AssessmentPlayerOptions";
import type { PlayerNavigation } from "@/shared/ui/patterns/exam/assessment-player-types";
import { strings } from "@/strings";
import { examPlayer } from "@/strings";
import { toExamQuestions } from "./attemptSnapshot";
import { CodeNotSaved, type AttemptAnswers } from "../answers/openAttemptAnswers";
import { attemptGates, attemptProblem } from "./gates";
import { runSavedCode } from "./codeRun";
import { useAttemptSession } from "./useAttemptSession";
import { useAttemptGestures } from "../gestures/useAttemptGestures";
import type { GestureTarget } from "../gestures/actions";
import { useOutageAnnouncement } from "./useOutageAnnouncement";
import { useExamTimer } from "./useExamTimer";
import { useExamPlayerView } from "../player/useExamPlayerView";
import { useEssayDraft } from "../player/useEssayDraft";
import { useActivityLog } from "./useActivityLog";
import { useMonitoringHeartbeat } from "./useMonitoringHeartbeat";
import { useProctoringRecording, type RecordingNotice } from "./useProctoringRecording";
import { recordingCameraStatus } from "../recording/registry";
import type { CameraBannerNotice } from "../player/CameraRecordingBanner";
import { useActionCues } from "./useActionCues";
import { playChoiceCue } from "./choiceCue";
import { usePresenceMonitor } from "../presence/usePresenceMonitor";
import type { PresenceChange } from "../presence/presenceTracker";
import { cues } from "@/lib/audio/cues";
import { announce } from "@/shared/a11y/announcer";

/** The activity event logged when each presence condition starts and ends. */
const PRESENCE_EVENTS = {
  away: { start: "PERSON_NOT_DETECTED", clear: "PERSON_DETECTED" },
  crowded: { start: "MULTIPLE_PERSONS_DETECTED", clear: "MULTIPLE_PERSONS_CLEARED" },
} as const satisfies Record<PresenceChange["condition"], Record<"start" | "clear", string>>;

/** How long the recovery banner stays visible after the proctoring camera comes back. */
export const CAMERA_RESUMED_BANNER_MS = 6_000;

export interface ActivePlayerInput {
  snapshot: AttemptSnapshot;
  candidateId: string;
  title: string;
  authoritativeDeadline?: number;
  answeringAllowed: boolean;
  deviceResult: DeviceResult | null;
  connectivity?: LockdownState["connectivity"];
}

/**
 * Everything an active attempt's screen does, without the screen: the answer and submission engines, the timer, the
 * essay drafts, gestures, the player's navigation and overlays, and which edits are allowed. The route only renders it.
 */
export function useActivePlayer({ snapshot, candidateId, title, authoritativeDeadline, answeringAllowed, deviceResult, connectivity }: ActivePlayerInput) {
  useEffect(() => { document.title = strings.exam.pageTitle(title); }, [title]);

  // Controlled so gestures can move through Contents, the questions and Review like the keyboard does.
  // Remembered on this device like the flags, so a restart reopens the question (or review) the student was on: the
  // briefing on Contents is for the first time in, and the clock keeps running while it is read again.
  const positionKey = `learnable.exam.${candidateId}.${snapshot.attemptId}.position`;
  const [navigation, setNavigation] = useState<PlayerNavigation>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(positionKey) ?? "null") as { view?: unknown; questionId?: unknown } | null;
      const questionId = typeof stored?.questionId === "string"
        && snapshot.questions.some(q => q.attemptQuestionId === stored.questionId) ? stored.questionId : null;
      if (stored?.view === "question" && questionId) return { questionId, view: "question", filter: "all" };
      if (stored?.view === "review") return { questionId, view: "review", filter: "all" };
    } catch { /* Fall back to the briefing. */ }
    return { questionId: null, view: "contents", filter: "all" };
  });
  // Remembered per candidate + attempt on this device so flagged questions survive a restart, and cleared on submit.
  const flagsKey = `learnable.exam.${candidateId}.${snapshot.attemptId}.flags`;
  const [flagged, setFlagged] = useState<string[]>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(flagsKey) ?? "null") as unknown;
      if (!Array.isArray(stored)) return [];
      const validIds = new Set(snapshot.questions.map(q => q.attemptQuestionId));
      return stored.filter((id): id is string => typeof id === "string" && validIds.has(id));
    } catch {
      return [];
    }
  });
  const [optionsOpen, setOptionsOpen] = useState(false);
  // Controlled so F1 can open Options straight on Keyboard and gestures.
  const [optionsView, setOptionsView] = useState<OptionsView>("menu");
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Contrast and Text size are chosen inside the Options overlay; the remaining time is shown or hidden in place.
  const playerView = useExamPlayerView();
  const [timerVisible, setTimerVisible] = useState(true);

  const session = useAttemptSession({ snapshot, candidateId, authoritativeDeadline });
  const { attempt, submission, answers, submissionState, deadlineAt } = session;
  const activity = useActivityLog(snapshot, candidateId);
  const { remainingMs } = useExamTimer(deadlineAt, () => {});
  const timeUp = remainingMs <= 0;
  // The snapshot has no duration, so the exam opens by saying how much time is left. Fixed at entry: the clock itself
  // is never read out every minute.
  // Where the list of keyboard shortcuts and gestures is follows it.
  const [entryDescription] = useState(() =>
    `${examPlayer.entryTimeRemaining(Math.max(1, Math.ceil(remainingMs / 60_000)))} ${examPlayer.controlsHint}`);

  // A restart that reopens past the contents skips the heading that says the time left, so it is said here, once,
  // with the time left at the moment the exam reopened.
  const [resumeNotice] = useState(() => {
    if (navigation.view === "contents") return null;
    const where = navigation.view === "review" ? examPlayer.resumedReview
      : examPlayer.resumedQuestion(snapshot.questions.findIndex(q => q.attemptQuestionId === navigation.questionId) + 1);
    return examPlayer.resumedAt(where, Math.max(1, Math.ceil(remainingMs / 60_000)));
  });
  useEffect(() => { if (resumeNotice) announce(resumeNotice); }, [resumeNotice]);

  const lockdownReportsOutage = connectivity !== undefined && connectivity !== "connected";
  useOutageAnnouncement(answers.status, lockdownReportsOutage);
  const offline = answers.status === "offline";
  const wasOffline = useRef(false);
  useEffect(() => {
    if (offline === wasOffline.current) return;
    wasOffline.current = offline;
    activity.record({ type: offline ? "NETWORK_DISCONNECTED" : "NETWORK_RECONNECTED", metadata: { reasonCode: "ConnectionLost" } });
  }, [offline, activity]);
  const openQuestion = navigation.view === "question" ? navigation.questionId : null;
  useEffect(() => {
    if (openQuestion) activity.record({ type: "QUESTION_OPENED", metadata: { attemptQuestionId: openQuestion } });
  }, [openQuestion, activity]);

  useEffect(() => {
    attempt?.setEditingAllowed(answeringAllowed && Boolean(submission?.canEdit));
  }, [attempt, submission, answeringAllowed, submissionState.phase]);
  const questions = toExamQuestions(snapshot);
  // Each essay is typed into local text and saved shortly after; everything below saves it first.
  const essays = useEssayDraft({
    questions, answers: answers.answers, save: (questionId, text) => edit(questionId, a => a.setText(questionId, text)),
    currentQuestionId: navigation.view === "question" ? navigation.questionId : null,
  });
  useEffect(() => {
    if (timeUp && submission) {
      essays.flush();
      activity.end("DeadlineReached");
      setConfirmOpen(false);
      void submission.recoverFinalization();
    }
  }, [timeUp, submission]);

  const conditions = {
    opened: Boolean(attempt), openFailed: session.openFailed, answers: answers.status, attemptMissing: answers.attemptMissing,
    submissionOpened: Boolean(submission), submissionCanEdit: Boolean(submission?.canEdit), submission: submissionState,
    answeringAllowed, timeUp, confirmOpen,
  };
  const { storageError, canEdit } = attemptGates(conditions);
  const problem = attemptProblem(conditions, {
    retryStorage: session.retryStorage,
    confirmConflict: () => attempt?.confirmConflict(),
    recoverAnswers: () => attempt?.recover(),
    recoverSubmission: () => void submission?.retry(),
    openSubmit: () => setConfirmOpen(true),
  });
  /** Applies an edit only while the student may answer; true when it was applied. */
  const edit = (questionId: string, apply: (attempt: AttemptAnswers) => void): boolean => {
    if (!canEdit || !attempt) return false;
    apply(attempt);
    activity.record({ type: "ANSWER_CHANGED", metadata: { attemptQuestionId: questionId } });
    return true;
  };
  // Choosing or unchoosing an option plays that option's own note at once, before the save; typing plays none.
  const optionOrder = (questionId: string) =>
    [...(snapshot.questions.find(q => q.attemptQuestionId === questionId)?.options ?? [])]
      .sort((a, b) => a.position - b.position).map(o => o.optionId);
  const select = (questionId: string, optionId: string) => {
    const before = answers.answers[questionId];
    if (edit(questionId, a => a.select(questionId, optionId))) playChoiceCue(optionOrder(questionId), before, optionId);
  };
  const setSelection = (questionId: string, optionIds: string[]) => {
    const before = answers.answers[questionId];
    if (edit(questionId, a => a.setSelection(questionId, optionIds))) playChoiceCue(optionOrder(questionId), before, optionIds);
  };

  // A run tests the program the exam service has saved, so it saves the editor's program (the untouched starter code
  // too, which no edit has saved yet; an unchanged program is not sent again), waits for that save and runs its revision.
  const runCode = async (questionId: string, code: string) => {
    const coding = snapshot.questions.find(q => q.attemptQuestionId === questionId)?.coding;
    if (!attempt || !coding || !canEdit) throw new CodeNotSaved();
    const done = cues.startLoading();
    try {
      if (code !== "") attempt.setCode(questionId, code);
      const revision = await attempt.savedRevision(questionId, code);
      const result = await runSavedCode({ attemptId: snapshot.attemptId, questionId }, revision, coding.examples);
      done("ready");
      return result;
    } catch (error) {
      done("error");
      throw error;
    }
  };

  const submitted = submissionState.phase === "submitted";
  useEffect(() => {
    try {
      if (submitted) localStorage.removeItem(flagsKey);
      else localStorage.setItem(flagsKey, JSON.stringify(flagged));
    } catch { /* Still works in memory for this session. */ }
  }, [flagsKey, flagged, submitted]);
  useEffect(() => {
    try {
      if (submitted || navigation.view === "contents") localStorage.removeItem(positionKey);
      else localStorage.setItem(positionKey, JSON.stringify({ view: navigation.view, questionId: navigation.questionId }));
    } catch { /* A restart opens on the briefing instead. */ }
  }, [positionKey, navigation.view, navigation.questionId, submitted]);
  useEffect(() => { if (submitted) activity.end("Submitted"); }, [submitted, activity]);
  // Live Monitoring sees the attempt as connected only while this device can still answer it.
  useMonitoringHeartbeat(snapshot.attemptId, candidateId, !submitted && !timeUp);
  // The proctoring camera records over the same span, when the exam service requires it for this attempt.
  // The camera is logged when it was not working at the device check, and whenever recording loses or regains it.
  const cameraLogged = useRef(false);
  useEffect(() => {
    if (cameraLogged.current || !deviceResult || deviceResult.cameraOk) return;
    cameraLogged.current = true;
    activity.record({ type: "CAMERA_UNAVAILABLE", metadata: { reasonCode: deviceResult.cameraProblem === "no-camera" ? "DeviceMissing" : "Unknown" } });
  }, [deviceResult, activity]);
  const [cameraNotice, setCameraNotice] = useState<CameraBannerNotice | null>(() => {
    const status = recordingCameraStatus(snapshot.attemptId);
    if (status === "PermissionDenied") return "denied";
    if (status === "DeviceUnavailable") return "unavailable";
    return null;
  });
  const onRecordingNotice = useCallback((notice: RecordingNotice) => {
    if (notice === "unavailable") {
      setCameraNotice("unavailable");
      activity.record({ type: "CAMERA_UNAVAILABLE", metadata: { reasonCode: "DeviceDisconnected" } });
    } else if (notice === "denied") {
      setCameraNotice("denied");
      activity.record({ type: "CAMERA_UNAVAILABLE", metadata: { reasonCode: "PermissionDenied" } });
    } else if (notice === "resumed") {
      setCameraNotice("resumed");
      activity.record({ type: "CAMERA_RESTORED", metadata: {} });
    } else {
      setCameraNotice(null);
    }
  }, [activity]);
  useProctoringRecording(snapshot, candidateId, deviceResult?.cameraDeviceId ?? null, !submitted && !timeUp, undefined, onRecordingNotice);
  useEffect(() => {
    if (submitted || timeUp) { setCameraNotice(null); return; }
    if (cameraNotice !== "resumed") return;
    const timer = setTimeout(() => setCameraNotice(null), CAMERA_RESUMED_BANNER_MS);
    return () => clearTimeout(timer);
  }, [cameraNotice, submitted, timeUp]);
  // Person presence (MSG16, and another person in frame): the camera the device check passed, while the attempt is open.
  // Each episode is logged once when it starts and once when it ends (reminders are not); another person in frame
  // makes the exam service flag the session for the examiner.
  const onPresenceChange = useCallback(({ condition, change }: PresenceChange) => {
    if (change === "remind") return;
    const type = PRESENCE_EVENTS[condition][change];
    activity.record({ type, metadata: {} });
  }, [activity]);
  const presence = usePresenceMonitor({
    deviceId: deviceResult?.cameraOk ? deviceResult.cameraDeviceId : null,
    enabled: Boolean(attempt) && !submitted && !timeUp,
    onChange: onPresenceChange,
  });
  // What gestures and the student's own shortcuts act on, and when they may not change it (they act only while the
  // student could do the same with the player's own controls).
  const actionTarget: GestureTarget = {
    questions, navigation, navigate: setNavigation, answers: answers.answers,
    select,
    setSelection,
  };
  const actionsBlocked = !canEdit || Boolean(problem) || optionsOpen;
  /** Opens the submit confirmation directly (Ctrl+Shift+Enter, or the closed fist held for five seconds). */
  const openSubmitConfirm = submission?.canEdit && answeringAllowed ? () => {
    essays.flush();
    setConfirmOpen(true);
  } : undefined;
  const gesture = useAttemptGestures({
    deviceResult,
    canStart: Boolean(attempt) && canEdit,
    blocked: actionsBlocked,
    submitted,
    target: actionTarget,
    openSubmitConfirm: confirmOpen ? undefined : openSubmitConfirm,
  });

  useActionCues({
    navigation, questionIds: questions.map(q => q.id), flagged, answersStatus: answers.status,
    submissionPhase: submissionState.phase, audioOutputDeviceId: deviceResult?.audioOutputDeviceId,
  });

  const selectSetting = (next: PlayerSetting) => {
    // The button's aria-pressed says whether the time is now hidden.
    if (next === "remainingTime") setTimerVisible(visible => !visible);
  };
  // The bar spans start to the current deadline, so an extension lengthens the whole limit.
  const timeLimit = timerVisible
    ? { remainingMs, totalMs: Math.max(remainingMs, Date.parse(deadlineAt) - Date.parse(snapshot.startedAt)), deadlineAt }
    : undefined;

  return {
    opened: Boolean(attempt), answersStatus: answers.status, submissionState, submitted, storageError, canEdit, problem,
    cameraNotice, questions, flagged, essays, gesture, actionTarget, actionsBlocked, entryDescription, lockdownReportsOutage, offline,
    navigation, setNavigation, optionsOpen, setOptionsOpen, optionsView, setOptionsView, confirmOpen, setConfirmOpen,
    playerView, timerVisible, timeLimit, remainingMs, selectSetting, timeUp, runCode, presence,
    retryStorage: () => attempt?.retryStorage(),
    toggleFlag: (questionId: string) => {
      if (!canEdit) return;
      setFlagged(items => items.includes(questionId) ? items.filter(id => id !== questionId) : [...items, questionId]);
    },
    /**
     * When the student may submit: from anywhere but the review page it goes to that page; from the review page it opens
     * the submit confirmation.
     */
    goToSubmission: submission?.canEdit && answeringAllowed ? () => {
      if (navigation.view !== "review") { setNavigation({ ...navigation, view: "review" }); return; }
      essays.flush();
      setConfirmOpen(true);
    } : undefined,
    openSubmitConfirm,
    confirmSubmit: () => { essays.flush(); activity.record({ type: "SUBMIT_REQUESTED", metadata: {} }); void submission?.request(); },
    select,
    setSelection,
    clear: (questionId: string) => { if (edit(questionId, a => a.clear(questionId))) cues.play("deselect"); },
    setCode: (questionId: string, code: string | undefined) => { edit(questionId, a => a.setCode(questionId, code)); },
  };
}
export type ActivePlayer = ReturnType<typeof useActivePlayer>;
