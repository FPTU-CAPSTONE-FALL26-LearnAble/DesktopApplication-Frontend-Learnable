import { useEffect, useMemo, useState } from "react";
import { useRouteAnnouncer } from "@/shared/a11y/useRouteAnnouncer";
import { announce } from "@/shared/a11y/announcer";
import { AssessmentPlayer } from "@/shared/ui/patterns/exam/AssessmentPlayer";
import { applyContrastTheme } from "@/shared/a11y/contrastTheme";
import type { ContrastOption } from "@/shared/ui/patterns/exam/AssessmentPlayerOptions";
import type { TextScaleOption } from "@/shared/ui/patterns/exam/AssessmentPlayerTextSizeOptions";
import { answerState, type Answers } from "@/shared/ui/patterns/exam/assessment-player-types";
import { a11ySettingsStore } from "@/features/a11y-profile";
import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import { SubmitConfirmDialog, useSubmitKey, playerControls } from "@/features/exam-taking";
import { examPlayer } from "@/strings";
import {
  assessmentPlayerCandidate,
  assessmentPlayerQuestions,
  assessmentPlayerTitle,
} from "@/app/dev/demos/data/assessmentPlayer";

/** Mock exam opened from the home demo cards; same player as web /demo/assessment-player. */
const DEMO_TOTAL_MS = 60 * 60 * 1000;
const DEMO_REMAINING_MS = 35 * 60 * 1000;

export function AssessmentPlayerDemoRoute() {
  const [answers, setAnswers] = useState<Answers>({});
  const [flagged, setFlagged] = useState<string[]>([]);
  const [textScale, setTextScale] = useState<TextScaleOption>(100);
  const [contrast, setContrast] = useState<ContrastOption>("default");
  const [remainingMs, setRemainingMs] = useState(DEMO_REMAINING_MS);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const answeredCount = useMemo(
    () => assessmentPlayerQuestions.filter((q) => answerState(answers[q.id])).length,
    [answers],
  );
  const controls = useMemo(
    () => playerControls({ shortcuts: [], gestures: DEFAULT_GESTURE_SETTINGS, gestureMode: "keyboard", gesturesUsable: false }),
    [],
  );

  const confirmSubmit = () => {
    setAnswers({});
    setFlagged([]);
    announce(examPlayer.attemptSubmitted, { assertive: true });
  };

  useSubmitKey({
    enabled: true,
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
        onGoToSubmission={() => setConfirmOpen(true)}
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
