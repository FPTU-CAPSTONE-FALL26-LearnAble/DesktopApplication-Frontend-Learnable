import { useEffect, useMemo, useState } from "react";
import type { ExamQuestion } from "@shared/domain/exam";
import type { AttemptQuestionType, AttemptSnapshot } from "@shared/domain/attempt";
import type { ClipLoader } from "@/api/examAudio";
import type { QuestionKind } from "@/shared/ui/patterns/exam/assessment-player-types";
import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import { useRouteAnnouncer } from "@/shared/a11y/useRouteAnnouncer";
import { announce } from "@/shared/a11y/announcer";
import { AssessmentPlayer } from "@/shared/ui/patterns/exam/AssessmentPlayer";
import { applyContrastTheme } from "@/shared/a11y/contrastTheme";
import type { ContrastOption, OptionsView } from "@/shared/ui/patterns/exam/AssessmentPlayerOptions";
import type { TextScaleOption } from "@/shared/ui/patterns/exam/AssessmentPlayerTextSizeOptions";
import {
  answerState,
  type Answers,
  type PlayerNavigation,
} from "@/shared/ui/patterns/exam/assessment-player-types";
import { a11ySettingsStore } from "@/features/a11y-profile";
import { examPlayer } from "@/strings";
import {
  applyGestureAction,
  chooseOptionById,
  GestureCamera,
  GestureIndicator,
  playerControls,
  QuestionAudioControls,
  questionAudioActions,
  readFocusedContent,
  SubmitConfirmDialog,
  SubmittedScreen,
  briefingSummary,
  reviewSummary,
  useControlsKey,
  useSummaryKey,
  useTimeLeftKey,
  useGestureInput,
  useGestureKey,
  useQuestionAudio,
  ReadQuestionsAloudSetting,
  useSubmitKey,
} from "@/features/exam-taking";
import { CheckOutPanel } from "@/features/exam-day";
import { useDemoCues } from "./useDemoCues";
import {
  assessmentPlayerCandidate,
  assessmentPlayerQuestions,
  assessmentPlayerRecordings,
  assessmentPlayerTitle,
} from "@/app/dev/demos/data/assessmentPlayer";

/** Mock exam opened from the home demo cards; same player as web /demo/assessment-player. */
const DEMO_TOTAL_MS = 60 * 60 * 1000;
const DEMO_REMAINING_MS = 35 * 60 * 1000;
const LETTERS = ["A", "B", "C", "D"] as const;

const demoGestureQuestions: ExamQuestion[] = assessmentPlayerQuestions.map((question, index) => ({
  id: question.id,
  index: index + 1,
  type: question.kind === "multi" ? "multiple_choice" : "single_choice",
  stem: question.prompt,
  options: (question.options ?? []).map((option, optionIndex) => ({
    id: typeof option === "string" ? option : option.id,
    letter: LETTERS[optionIndex] ?? String(optionIndex + 1),
    text: typeof option === "string" ? option : option.text,
  })),
}));

const ATTEMPT_TYPES: Record<QuestionKind, AttemptQuestionType> = {
  single: "Single", multi: "Multiple", essay: "Essay", textarea: "Essay", coding: "Coding",
};
const NEVER_EXPIRES = "2099-01-01T00:00:00Z";
const recording = (key: string) => {
  const url = assessmentPlayerRecordings[key];
  return url ? { url, expiresAt: NEVER_EXPIRES } : null;
};

/**
 * The demo questions as the exam service's attempt would carry them, so the real question audio runs here: speakers
 * beside recorded items, Ctrl+5 / Ctrl+1–4, and the Ctrl+Shift+5 read-through.
 */
const demoAudioSnapshot = {
  attemptId: "demo-attempt",
  scenario: null,
  questions: assessmentPlayerQuestions.map((question, index) => ({
    attemptQuestionId: question.id,
    questionType: ATTEMPT_TYPES[question.kind],
    position: index + 1,
    content: question.prompt,
    maxWords: null,
    audio: recording(question.id),
    answerFormat: question.essay?.format ?? null,
    options: (question.options ?? []).map((option, optionIndex) => {
      const optionId = typeof option === "string" ? option : option.id;
      return {
        optionId,
        position: optionIndex + 1,
        label: LETTERS[optionIndex] ?? String(optionIndex + 1),
        content: typeof option === "string" ? option : option.text,
        audio: recording(`${question.id}/${optionId}`),
      };
    }),
  })),
} as unknown as AttemptSnapshot;

/** Hands the bundled recordings straight to the player; the real loader fetches them through main. */
const demoClips: ClipLoader = {
  load: async (request) => request.link?.url ?? null,
  dispose: () => {},
};

export function AssessmentPlayerDemoRoute() {
  const [answers, setAnswers] = useState<Answers>({});
  const [flagged, setFlagged] = useState<string[]>([]);
  const [navigation, setNavigation] = useState<PlayerNavigation>({
    questionId: null,
    view: "contents",
    filter: "all",
  });
  const [textScale, setTextScale] = useState<TextScaleOption>(100);
  const [contrast, setContrast] = useState<ContrastOption>("default");
  const [remainingMs, setRemainingMs] = useState(DEMO_REMAINING_MS);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [optionsView, setOptionsView] = useState<OptionsView>("menu");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);
  const [checkedOut, setCheckedOut] = useState(false);

  const gestureAnswers: Record<string, string | string[]> = {};
  for (const [id, value] of Object.entries(answers)) {
    if (typeof value === "string" || Array.isArray(value)) gestureAnswers[id] = value;
  }

  /** What gestures and Ctrl+Enter answer through: the demo's own answers. */
  const actionTarget = {
    questions: demoGestureQuestions,
    navigation,
    navigate: setNavigation,
    answers: gestureAnswers,
    select: (questionId: string, optionId: string) =>
      setAnswers((previous) => ({ ...previous, [questionId]: optionId })),
    setSelection: (questionId: string, optionIds: string[]) =>
      setAnswers((previous) => ({ ...previous, [questionId]: optionIds })),
  };

  const actionsBlocked = Boolean(submittedAt) || optionsOpen || confirmOpen;
  const gesture = useGestureInput({
    settings: DEFAULT_GESTURE_SETTINGS,
    autoStart: false,
    // Keep the demo showing the student-facing webcam window (not the dev telemetry card).
    debug: false,
    onAction: (action) => {
      if (action === "read") { readFocusedContent(); return; }
      if (actionsBlocked) return;
      applyGestureAction(action, actionTarget);
    },
    onSubmitHold: actionsBlocked ? undefined : () => setConfirmOpen(true),
  });

  const audio = useQuestionAudio(
    demoAudioSnapshot,
    // Like ExamRoute: no question is open once submitted, so the receipt's own Ctrl+5 is heard.
    !submittedAt && navigation.view === "question" ? navigation.questionId : null,
    demoClips,
    (optionId) => chooseOptionById(actionTarget, optionId),
    {
      answered: (questionId) => answerState(answers[questionId]),
      openQuestion: (questionId) => setNavigation({ ...navigation, questionId, view: "question" }),
      movingBlocked: actionsBlocked || confirmOpen,
    },
  );

  const tones = useDemoCues({ questions: assessmentPlayerQuestions, answers, flagged, navigation });

  const answeredCount = useMemo(
    () => assessmentPlayerQuestions.filter((q) => answerState(answers[q.id])).length,
    [answers],
  );
  const controls = useMemo(
    () =>
      playerControls({
        shortcuts: [],
        gestures: DEFAULT_GESTURE_SETTINGS,
        gestureMode: gesture.mode,
        gesturesUsable: gesture.offered,
      }),
    [gesture.mode, gesture.offered],
  );

  const confirmSubmit = () => {
    setSubmittedAt(new Date().toISOString());
    setCheckedOut(false);
    announce(examPlayer.attemptSubmitted, { assertive: true });
    tones.submitted();
  };

  const resetDemo = () => {
    setSubmittedAt(null);
    setCheckedOut(false);
    setAnswers({});
    setFlagged([]);
    setNavigation({ questionId: null, view: "contents", filter: "all" });
  };

  // Ctrl+5 off a question and Ctrl+T, matching ExamRoute.
  useSummaryKey({
    enabled: !submittedAt && !confirmOpen && navigation.view !== "question",
    summary: () => navigation.view === "review"
      ? reviewSummary({
          answered: assessmentPlayerQuestions.map(q => answerState(answers[q.id])),
          flagged: assessmentPlayerQuestions.map(q => flagged.includes(q.id)),
          remainingMs,
        })
      : briefingSummary({ title: assessmentPlayerTitle, questionTitles: assessmentPlayerQuestions.map(q => q.title), remainingMs }),
  });
  useTimeLeftKey({ enabled: !submittedAt, remainingMs: () => remainingMs });

  // F1 shows or hides Options → Keyboard and gestures, matching ExamRoute.
  useControlsKey({
    enabled: !submittedAt && !confirmOpen,
    onPress: () => {
      const showing = optionsOpen && optionsView === "controls";
      setOptionsView(showing ? "menu" : "controls");
      setOptionsOpen(!showing);
    },
  });

  useGestureKey({
    enabled: !submittedAt && !confirmOpen && gesture.offered && !gesture.starting,
    onPress: gesture.toggle,
  });

  useSubmitKey({
    enabled: !submittedAt,
    onPress: () => {
      if (confirmOpen) {
        setConfirmOpen(false);
        confirmSubmit();
      } else {
        setConfirmOpen(true);
      }
    },
  });

  useEffect(() => {
    const id = window.setInterval(() => setRemainingMs((ms) => Math.max(0, ms - 1000)), 1000);
    return () => window.clearInterval(id);
  }, []);

  useRouteAnnouncer(
    `${assessmentPlayerTitle} - LearnAble Assessment`,
    assessmentPlayerTitle,
  );

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.reduceMotion = "true";
    return () => {
      delete root.dataset.reduceMotion;
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (textScale === 100) root.style.removeProperty("--text-scale");
    else root.style.setProperty("--text-scale", String(textScale / 100));
    return () => {
      const storedScale = a11ySettingsStore.getState().textScale;
      if (storedScale === 100) root.style.removeProperty("--text-scale");
      else root.style.setProperty("--text-scale", String(storedScale / 100));
    };
  }, [textScale]);

  useEffect(() => {
    applyContrastTheme(contrast);
    // Give the app's own theme back on leaving.
    return () => applyContrastTheme(a11ySettingsStore.getState().theme);
  }, [contrast]);

  if (submittedAt) {
    return (
      <>
        <div className="flex flex-wrap items-center gap-4 border-b border-dashed border-border bg-secondary px-6 py-3 text-sm">
          <strong>Demo</strong>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={checkedOut} onChange={e => setCheckedOut(e.target.checked)} />
            Checked out
          </label>
          <button type="button" className="underline" onClick={resetDemo}>Back to exam</button>
        </div>
        <SubmittedScreen
          receipt={{ receiptId: "demo-receipt", submittedAt }}
          summary={{
            studentName: assessmentPlayerCandidate.name,
            studentCode: assessmentPlayerCandidate.id,
            examName: "PRO192 - Final Exam",
            subjectCode: "PRO192",
            room: "AL-R302",
            seat: "A12",
          }}
          next={<CheckOutPanel checkedOut={checkedOut} onSignOut={resetDemo} />}
        />
      </>
    );
  }

  return (
    <>
      <AssessmentPlayer
        title={assessmentPlayerTitle}
        candidate={assessmentPlayerCandidate}
        exam={{ name: "PRO192 - Final Exam", id: "07342" }}
        timeLimit={{ remainingMs, totalMs: DEMO_TOTAL_MS }}
        questions={assessmentPlayerQuestions}
        answers={answers}
        flagged={flagged}
        navigation={navigation}
        onNavigationChange={setNavigation}
        optionsOpen={optionsOpen}
        onOptionsOpenChange={setOptionsOpen}
        optionsView={optionsView}
        onOptionsViewChange={setOptionsView}
        inputModeIndicator={
          <GestureIndicator
            mode={gesture.mode}
            starting={gesture.starting}
            onToggle={gesture.toggle}
            offered={gesture.offered}
            shortcut={gesture.offered ? examPlayer.gestureToggle.shortcut : undefined}
            notice={gesture.fallbackNotice}
            onDismissNotice={gesture.dismissFallbackNotice}
          />
        }
        sidebarFooter={
          <GestureCamera
            videoRef={gesture.videoRef}
            status={gesture.status}
            debug={gesture.debug}
            settings={DEFAULT_GESTURE_SETTINGS}
            cameraOn={gesture.mode === "gesture"}
            docked
          />
        }
        contrast={contrast}
        onContrastChange={setContrast}
        textScale={textScale}
        onTextScaleChange={setTextScale}
        questionActions={questionAudioActions(audio)}
        feedback={audio.question ? <QuestionAudioControls player={audio} /> : undefined}
        controls={controls}
        controlsShortcut={examPlayer.controls.openKey}
        optionsHostSettings={<ReadQuestionsAloudSetting />}
        onAnswerChange={(questionId, value) =>
          setAnswers((previous) => ({ ...previous, [questionId]: value }))
        }
        onToggleFlag={(questionId) =>
          setFlagged((items) =>
            items.includes(questionId)
              ? items.filter((id) => id !== questionId)
              : [...items, questionId],
          )
        }
        onGoToSubmission={() => {
          if (navigation.view !== "review") {
            setNavigation((current) => ({ ...current, view: "review" }));
            return;
          }
          setConfirmOpen(true);
        }}
        onStartOver={() => {
          setAnswers({});
          setFlagged([]);
        }}
      />
      <SubmitConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        canConfirm
        answeredCount={answeredCount}
        totalCount={assessmentPlayerQuestions.length}
        onConfirm={confirmSubmit}
      />
    </>
  );
}
