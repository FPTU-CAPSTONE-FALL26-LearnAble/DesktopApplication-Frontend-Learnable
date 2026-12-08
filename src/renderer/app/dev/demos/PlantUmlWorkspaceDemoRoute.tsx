import { useEffect, useMemo, useState } from "react";
import { useRouteAnnouncer } from "@/shared/a11y/useRouteAnnouncer";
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
import { SubmitConfirmDialog } from "@/features/exam-taking";
import { useDemoCues } from "./useDemoCues";
import { assessmentPlayerCandidate } from "@/app/dev/demos/data/assessmentPlayer";
import {
  firstPlantUmlQuestionId,
  plantUmlStarterAnswers,
  plantUmlWorkspaceQuestions,
  plantUmlWorkspaceTitle,
  renderDemoPlantUml,
} from "@/app/dev/demos/data/plantUmlWorkspace";

const DEMO_TOTAL_MS = 60 * 60 * 1000;
const DEMO_REMAINING_MS = 35 * 60 * 1000;

/** The assessment player opened on a PlantUML essay, with an offline stand-in renderer; same as web /demo/plantuml-workspace. */
export function PlantUmlWorkspaceDemoRoute() {
  const [answers, setAnswers] = useState<Answers>(plantUmlStarterAnswers);
  const [flagged, setFlagged] = useState<string[]>([]);
  const [navigation, setNavigation] = useState<PlayerNavigation>({
    questionId: firstPlantUmlQuestionId,
    view: "question",
    filter: "all",
  });
  const [textScale, setTextScale] = useState<TextScaleOption>(100);
  const [contrast, setContrast] = useState<ContrastOption>("default");
  const [remainingMs, setRemainingMs] = useState(DEMO_REMAINING_MS);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const tones = useDemoCues({ questions: plantUmlWorkspaceQuestions, answers, flagged, navigation });

  const answeredCount = useMemo(
    () => plantUmlWorkspaceQuestions.filter((q) => answerState(answers[q.id])).length,
    [answers],
  );

  useEffect(() => {
    const id = window.setInterval(
      () => setRemainingMs((ms) => Math.max(0, ms - 1000)),
      1000,
    );
    return () => window.clearInterval(id);
  }, []);

  useRouteAnnouncer(`${plantUmlWorkspaceTitle} - LearnAble Assessment`, plantUmlWorkspaceTitle);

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
        title={plantUmlWorkspaceTitle}
        candidate={assessmentPlayerCandidate}
        exam={{ name: "SWR302 - Practice", id: "07342" }}
        timeLimit={{ remainingMs, totalMs: DEMO_TOTAL_MS }}
        questions={plantUmlWorkspaceQuestions}
        answers={answers}
        flagged={flagged}
        navigation={navigation}
        onNavigationChange={setNavigation}
        contrast={contrast}
        onContrastChange={setContrast}
        textScale={textScale}
        onTextScaleChange={setTextScale}
        onRenderPlantUml={renderDemoPlantUml}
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
        totalCount={plantUmlWorkspaceQuestions.length}
        onConfirm={() => {
          tones.submitted();
          setAnswers(plantUmlStarterAnswers);
          setFlagged([]);
          setNavigation({ questionId: firstPlantUmlQuestionId, view: "question", filter: "all" });
        }}
      />
    </>
  );
}
