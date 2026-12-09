import { useEffect, useMemo, useState } from "react";
import type { ExamQuestion } from "@shared/domain/exam";
import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import { useRouteAnnouncer } from "@/shared/a11y/useRouteAnnouncer";
import { announce } from "@/shared/a11y/announcer";
import { AssessmentPlayer } from "@/shared/ui/patterns/exam/AssessmentPlayer";
import { applyContrastTheme } from "@/shared/a11y/contrastTheme";
import type { ContrastOption } from "@/shared/ui/patterns/exam/AssessmentPlayerOptions";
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
  GestureCamera,
  GestureIndicator,
  playerControls,
  readFocusedContent,
  SubmitConfirmDialog,
  SubmittedScreen,
  useGestureInput,
  useSubmitKey,
} from "@/features/exam-taking";
import { CheckOutPanel } from "@/features/exam-day";
import { useDemoCues } from "./useDemoCues";
import {
  assessmentPlayerCandidate,
  assessmentPlayerQuestions,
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
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);
  const [checkedOut, setCheckedOut] = useState(false);

  const gestureAnswers: Record<string, string | string[]> = {};
  for (const [id, value] of Object.entries(answers)) {
    if (typeof value === "string" || Array.isArray(value)) gestureAnswers[id] = value;
  }

  const gesture = useGestureInput({
    settings: DEFAULT_GESTURE_SETTINGS,
    autoStart: false,
    // Keep the demo showing the student-facing webcam window (not the dev telemetry card).
    debug: false,
    onAction: (action) => {
      if (action === "read") { readFocusedContent(); return; }
      applyGestureAction(action, {
        questions: demoGestureQuestions,
        navigation,
        navigate: setNavigation,
        answers: gestureAnswers,
        select: (questionId, optionId) =>
          setAnswers((previous) => ({ ...previous, [questionId]: optionId })),
        setSelection: (questionId, optionIds) =>
          setAnswers((previous) => ({ ...previous, [questionId]: optionIds })),
      });
    },
  });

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
        >
          <CheckOutPanel checkedOut={checkedOut} onSignOut={resetDemo} />
        </SubmittedScreen>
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
        inputModeIndicator={
          <GestureIndicator
            mode={gesture.mode}
            starting={gesture.starting}
            onToggle={gesture.toggle}
            offered={gesture.offered}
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
        controls={controls}
        controlsShortcut={examPlayer.controls.openKey}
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
