/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRight, BookOpen, Check, Menu } from "lucide-react";
import { Button } from "@/shared/ui/primitives/button";
import { vi } from "@/shared/strings/vi";
import {
  answerState,
  type Answer,
  type Answers,
  type CodeRunResult,
  type PlayerNavigation,
  type PlayerQuestion as PlayerQuestionData,
  type PlayerScenario,
  type PlayerView,
  usesWorkspace,
} from "./assessment-player-types";
import type { PlantUmlRenderer } from "./plantUmlRender";
import { AssessmentPlayerOverview } from "./AssessmentPlayerOverview";
import {
  AssessmentPlayerOptions,
  type ContrastOption,
  type OptionsView,
  type PlayerControls,
  type PlayerSetting,
  type TextScaleOption,
} from "./AssessmentPlayerOptions";
import { AssessmentPlayerShell } from "./AssessmentPlayerShell";
import { PlayerQuestion } from "./PlayerQuestion";
import { QuestionReviewList } from "./QuestionReviewList";
import { QuestionNavigatorPanel } from "./QuestionNavigatorPanel";
import { QuestionStrip, type TestsSummary } from "./QuestionStrip";
import { QuestionPager } from "./QuestionPager";
import { ExamTimeBar } from "./ExamTimeBar";
import { ExamInfo, type ExamInfoProps } from "./ExamInfo";
import { hasScenarioContent, ScenarioCard, ScenarioSidebar } from "./ScenarioPanel";

export interface AssessmentPlayerProps {
  /** Embedded previews must not add a second main landmark inside their host page. */
  embedded?: boolean;
  /** Assessment name shown above the contents table. */
  title: string;
  candidate: { id: string; name: string };
  /** Optional course/exam code displayed in the top bar. Prefer `exam`. */
  examCode?: string;
  /** Exam name, ID and server-issued verification image, shown beside the candidate. */
  exam?: ExamInfoProps;
  /** Optional remaining time string displayed centered in the top bar. */
  remainingTime?: string;
  questions: PlayerQuestionData[];
  answers: Answers;
  flagged: string[];
  onAnswerChange: (questionId: string, value: Answer) => void;
  onToggleFlag: (questionId: string) => void;
  /** Clears answers and flags; kept optional for host compatibility. */
  onStartOver?: () => void;
  /** Supply with onNavigationChange for a controlled live attempt. */
  navigation?: PlayerNavigation;
  onNavigationChange?: (navigation: PlayerNavigation) => void;
  /** Connection/save status label; defaults to "Connected" for standalone demos. */
  status?: ReactNode;
  timer?: ReactNode;
  /** Draws the media-player style time bar in the questions panel; ignored when `timer` is given. */
  timeLimit?: { remainingMs: number; totalMs: number; deadlineAt?: string };
  saveStatus?: ReactNode;
  inputModeIndicator?: ReactNode;
  /** Prevent answer, reset and flag changes while submitting or expired. */
  interactionLocked?: boolean;
  /** Disable until the host can durably clear a response on the server. */
  canClearAnswer?: boolean;
  selectedSetting?: PlayerSetting;
  contrast?: ContrastOption;
  onContrastChange?: (contrast: ContrastOption) => void;
  textScale?: TextScaleOption;
  onTextScaleChange?: (textScale: TextScaleOption) => void;
  onGoToSubmission?: () => void;
  onSelectSetting?: (setting: PlayerSetting) => void;
  enabledSettings?: PlayerSetting[];
  optionsOpen?: boolean;
  onOptionsOpenChange?: (open: boolean) => void;
  /** Supply with onOptionsViewChange to open the options on a given view, such as "controls". */
  optionsView?: OptionsView;
  onOptionsViewChange?: (view: OptionsView) => void;
  /** The keyboard shortcuts and gestures in force, listed under Options → Keyboard and gestures. */
  controls?: PlayerControls;
  /** The key the host binds to open that list (ARIA key name, e.g. "F1"). */
  controlsShortcut?: string;
  /** The host app's own settings, shown in the Options menu (see AssessmentPlayerOptions). */
  optionsHostSettings?: ReactNode;
  /** Host feedback inside the frame, above the scrolling questions. */
  feedback?: ReactNode;
  /** Focus the recovered view when a full-page host finishes loading it. */
  focusOnMount?: boolean;
  /** Admission context read with the first Contents heading only. */
  entryDescription?: string;
  /** Runs a coding question's code against its sample tests (never scored). */
  onRunCode?: (questionId: string, code: string) => Promise<CodeRunResult>;
  /** Draws PlantUML essay diagrams; without it those questions show no preview. */
  onRenderPlantUml?: PlantUmlRenderer;
  /** Shared exam scenario/context (e.g. an SWR case study) that applies across questions. */
  scenario?: PlayerScenario | null;
  /** Optional host content docked in the right sidebar below the question navigator. */
  sidebarFooter?: ReactNode;
  /** Host controls placed inside choice questions, such as buttons that play recorded audio. */
  questionActions?: QuestionActionSlots;
}

/** Host controls placed inside a choice question; each returns null where it has none. */
export interface QuestionActionSlots {
  /** Beside the question text. */
  stem?: (questionId: string) => ReactNode;
  /** At the end of an option's row, outside its label, so using it never answers. */
  option?: (questionId: string, optionId: string) => ReactNode;
}

/**
 * Full-window assessment player: contents, one question at a time, and review.
 * Answers and flags are controlled so the host can persist them.
 */
export function AssessmentPlayer({
  embedded = false,
  title,
  candidate,
  examCode,
  exam,
  remainingTime,
  questions,
  answers,
  flagged,
  onAnswerChange,
  onToggleFlag,
  navigation,
  onNavigationChange,
  status = vi.exam.player.connected,
  timer,
  timeLimit,
  saveStatus,
  inputModeIndicator,
  interactionLocked = false,
  canClearAnswer = true,
  selectedSetting,
  contrast,
  onContrastChange,
  textScale,
  onTextScaleChange,
  onGoToSubmission,
  onSelectSetting,
  enabledSettings,
  optionsOpen: controlledOptionsOpen,
  onOptionsOpenChange,
  optionsView,
  onOptionsViewChange,
  controls,
  controlsShortcut,
  optionsHostSettings,
  feedback,
  focusOnMount = false,
  entryDescription,
  onRunCode,
  onRenderPlantUml,
  scenario,
  sidebarFooter,
  questionActions,
}: AssessmentPlayerProps) {
  const [localNavigation, setLocalNavigation] = useState<PlayerNavigation>({
    questionId: null,
    view: "contents",
    filter: "all",
  });
  const position = navigation ?? localNavigation;
  const { view } = position;
  const [showEntryDescription, setShowEntryDescription] = useState(true);
  useEffect(() => {
    if (view !== "contents") setShowEntryDescription(false);
  }, [view]);
  const index = Math.max(
    0,
    questions.findIndex((q) => q.id === position.questionId),
  );
  const navigate = (patch: Partial<PlayerNavigation>) => {
    const next = { ...position, ...patch };
    if (!navigation) setLocalNavigation(next);
    onNavigationChange?.(next);
  };

  const [localOptionsOpen, setLocalOptionsOpen] = useState(false);
  const optionsOpen = controlledOptionsOpen ?? localOptionsOpen;
  const setOptionsOpen = (open: boolean) => {
    if (controlledOptionsOpen === undefined) setLocalOptionsOpen(open);
    onOptionsOpenChange?.(open);
  };

  const activeScenario = hasScenarioContent(scenario) ? scenario : null;
  const [scenarioOpen, setScenarioOpen] = useState(false);
  const scenarioPanelId = useId();
  const scenarioButtonRef = useRef<HTMLButtonElement>(null);
  const showScenarioToggle = Boolean(activeScenario && view !== "contents");
  const showScenarioSidebar = Boolean(showScenarioToggle && scenarioOpen);
  const closeScenario = () => {
    setScenarioOpen(false);
    scenarioButtonRef.current?.focus();
  };

  const current = questions[index];
  // Coding and PlantUML questions take the whole width.
  const coding = view === "question" && usesWorkspace(current);
  // A coding assessment (every question is coding) navigates with the bottom
  // question strip on every screen, review included, never the side panel.
  const codingExam =
    questions.length > 0 &&
    questions.every((question) => question.kind === "coding");
  const useStrip = coding || codingExam;
  // Latest run per coding question: reopening the question shows it again,
  // and the question strip shows its test count.
  const [runResults, setRunResults] = useState<Record<string, CodeRunResult>>(
    {},
  );
  // Coding questions whose run is still going (shown on the strip and on return).
  const [pendingRuns, setPendingRuns] = useState<Record<string, true>>({});
  const runSummaries = useMemo(() => {
    const summaries: Record<string, TestsSummary> = {};
    for (const question of questions) {
      const result = runResults[question.id];
      if (!result) continue;
      summaries[question.id] = {
        passed:
          result.status === "compiled"
            ? result.tests.filter((test) => test.outcome === "passed").length
            : 0,
        total: question.coding?.samples.length ?? 0,
      };
    }
    return summaries;
  }, [questions, runResults]);
  const mainRef = useRef<HTMLElement>(null);
  const ContentRegion = embedded ? "section" : "main";
  const optionsButtonRef = useRef<HTMLButtonElement>(null);
  const previousPosition = useRef({ view, questionId: current?.id });
  const initialFocus = useRef(true);
  /** The question opened from the review list, to refocus on the way back. */
  const reviewReturnId = useRef<string | null>(null);
  useEffect(() => {
    const previous = previousPosition.current;
    previousPosition.current = { view, questionId: current?.id };
    const first = initialFocus.current;
    initialFocus.current = false;
    if (
      !(first && focusOnMount) &&
      previous.view === view &&
      previous.questionId === current?.id
    ) {
      return;
    }
    // Back on review from a question opened there: land on that question's
    // row, not the top, so the student keeps their place in the list.
    // Kept while the student moves between questions; dropped once they
    // reach review or the contents.
    const returnTo = reviewReturnId.current;
    if (view !== "question") reviewReturnId.current = null;
    if (view === "review" && previous.view === "question" && returnTo) {
      const row = mainRef.current?.querySelector<HTMLElement>(
        `[data-review-question="${CSS.escape(returnTo)}"]`,
      );
      if (row) {
        row.focus();
        return;
      }
    }
    const heading =
      view === "question"
        ? mainRef.current?.querySelector<HTMLElement>("h2")
        : document.getElementById(
            view === "review" ? "review-heading" : "contents-heading",
          );
    heading?.focus();
  }, [view, current?.id, focusOnMount]);

  const answeredCount = questions.filter((question) =>
    answerState(answers[question.id]),
  ).length;
  const unattemptedNumbers = questions.flatMap((question, i) =>
    answerState(answers[question.id]) ? [] : [i + 1],
  );
  const flaggedNumbers = questions.flatMap((question, i) =>
    flagged.includes(question.id) ? [i + 1] : [],
  );
  // "Multiple choice" ×1, "Multiple response" ×1, in the order they first appear.
  const questionTypes = useMemo(() => {
    const counts = new Map<string, number>();
    for (const question of questions) {
      counts.set(question.title, (counts.get(question.title) ?? 0) + 1);
    }
    return [...counts].map(([typeTitle, count]) => ({ title: typeTitle, count }));
  }, [questions]);

  const panelTimer =
    timer ?? (timeLimit ? <ExamTimeBar {...timeLimit} /> : remainingTime);
  const headerTimer =
    timer ??
    (timeLimit ? <ExamTimeBar {...timeLimit} variant="inline" /> : remainingTime);

  const goTo = (nextIndex: number) => {
    const question = questions[nextIndex];
    if (question) navigate({ questionId: question.id, view: "question" });
  };

  const openFromReview = (nextIndex: number) => {
    reviewReturnId.current = questions[nextIndex]?.id ?? null;
    goTo(nextIndex);
  };

  const navigatorItems = questions.map((question) => ({
    id: question.id,
    answered: answerState(answers[question.id]),
    flagged: flagged.includes(question.id),
  }));

  const questionNode = current ? (
    <PlayerQuestion
      key={current.id}
      question={current}
      questionNumber={index + 1}
      questionCount={questions.length}
      stemAction={questionActions?.stem?.(current.id)}
      optionAction={
        questionActions?.option
          ? (optionId) => questionActions.option?.(current.id, optionId)
          : undefined
      }
      answer={answers[current.id]}
      flagged={flagged.includes(current.id)}
      onAnswerChange={(value) => {
        if (
          !interactionLocked &&
          !optionsOpen &&
          (canClearAnswer || answerState(value))
        ) {
          onAnswerChange(current.id, value);
        }
      }}
      onReset={
        canClearAnswer
          ? () => {
              if (!interactionLocked && !optionsOpen) {
                onAnswerChange(current.id, undefined);
              }
            }
          : undefined
      }
      onToggleFlag={() => {
        if (!interactionLocked && !optionsOpen) {
          onToggleFlag(current.id);
        }
      }}
      disabled={interactionLocked}
      lastCodeRun={current ? runResults[current.id] : undefined}
      codeRunPending={current ? Boolean(pendingRuns[current.id]) : false}
      onRenderPlantUml={onRenderPlantUml}
      className={coding ? undefined : "mx-auto max-w-player"}
      onRunCode={
        onRunCode && current
          ? async (code: string) => {
              const questionId = current.id;
              setPendingRuns((all) => ({ ...all, [questionId]: true }));
              try {
                const result = await onRunCode(questionId, code);
                setRunResults((all) => ({ ...all, [questionId]: result }));
                return result;
              } finally {
                setPendingRuns((all) => {
                  const rest = { ...all };
                  delete rest[questionId];
                  return rest;
                });
              }
            }
          : undefined
      }
    />
  ) : null;

  return (
    <div className="flex flex-col">
      <AssessmentPlayerShell
        candidate={candidate}
        status={status}
        meta={exam ? undefined : examCode}
        examInfo={exam ? <ExamInfo {...exam} /> : undefined}
        // Without exam info the page still needs one level-one heading (WCAG 1.3.1).
        headerContent={exam ? undefined : <h1 className="sr-only">{title}</h1>}
        center={
          headerTimer ? (
            // Shown here only while the questions panel is hidden.
            <div className={useStrip ? undefined : "lg:hidden"}>
              {headerTimer}
            </div>
          ) : undefined
        }
        trailing={
          <div className="flex flex-wrap items-center justify-end gap-3">
            {saveStatus}
            {inputModeIndicator}
            {showScenarioToggle ? (
              <Button
                ref={scenarioButtonRef}
                data-player-scenario
                type="button"
                variant={scenarioOpen ? "default" : "outline-strong"}
                size="xl"
                className="rounded"
                aria-expanded={scenarioOpen}
                aria-controls={scenarioPanelId}
                aria-label={
                  scenarioOpen
                    ? vi.exam.player.closeScenario
                    : vi.exam.player.openScenario
                }
                onClick={() => setScenarioOpen((open) => !open)}
              >
                <BookOpen
                  aria-hidden
                  className="size-[calc(1.25rem*var(--text-scale))]"
                />
                <span>{vi.exam.player.scenario}</span>
              </Button>
            ) : null}
            <Button
              ref={optionsButtonRef}
              data-player-options
              variant="outline-strong"
              size="xl"
              className="rounded"
              aria-label={vi.exam.player.openOptions}
              aria-expanded={optionsOpen}
              onClick={() => setOptionsOpen(!optionsOpen)}
            >
              <Menu
                aria-hidden
                className="size-[calc(1.25rem*var(--text-scale))]"
              />
              <span>{vi.exam.player.options}</span>
            </Button>
          </div>
        }
      >
        <AssessmentPlayerOptions
          open={optionsOpen}
          onOpenChange={setOptionsOpen}
          selectedSetting={selectedSetting}
          contrast={contrast}
          onContrastChange={onContrastChange}
          textScale={textScale}
          onTextScaleChange={onTextScaleChange}
          onGoToSubmission={onGoToSubmission}
          onSelectSetting={onSelectSetting}
          interactionLocked={interactionLocked}
          enabledSettings={enabledSettings}
          onRestoreFocus={() => optionsButtonRef.current?.focus()}
          controls={controls}
          controlsShortcut={controlsShortcut}
          view={optionsView}
          onViewChange={onOptionsViewChange}
          hostSettings={optionsHostSettings}
        />
        {feedback}
        {/* DOM order = reading/Tab order: scenario (when open), question, its controls, then the navigator. */}
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {showScenarioSidebar && activeScenario ? (
            <ScenarioSidebar
              id={scenarioPanelId}
              scenario={activeScenario}
              onClose={closeScenario}
            />
          ) : null}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <ContentRegion
              ref={mainRef}
              id={embedded ? undefined : "main"}
              tabIndex={-1}
              className={
                coding
                  ? "flex min-h-0 w-full flex-1 flex-col p-2 pt-0"
                  : "mx-2 mb-2 flex min-h-0 flex-1 flex-col overflow-y-auto rounded border border-border-strong bg-background px-4 py-8 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring focus-visible:outline-solid sm:px-8 sm:py-10"
              }
            >
              {coding ? (
                <fieldset
                  disabled={interactionLocked}
                  className="flex min-h-0 min-w-0 flex-1 flex-col"
                >
                  {questionNode}
                </fieldset>
              ) : (
                <div className="mx-auto w-full max-w-player">
                  {view === "question" && current ? (
                    <fieldset
                      disabled={interactionLocked}
                      className="min-w-0"
                    >
                      {questionNode}
                    </fieldset>
                  ) : (
                    <section
                      aria-labelledby={
                        view === "review"
                          ? "review-heading"
                          : "contents-heading"
                      }
                    >
                      <AssessmentPlayerOverview
                        title={title}
                        entryDescription={
                          showEntryDescription ? entryDescription : undefined
                        }
                        answeredCount={answeredCount}
                        questionCount={questions.length}
                        questionTypes={questionTypes}
                        unattemptedNumbers={unattemptedNumbers}
                        flaggedNumbers={flaggedNumbers}
                        view={view}
                        onFinishAndSubmit={onGoToSubmission}
                        interactionLocked={interactionLocked}
                      />
                      {view === "contents" && activeScenario ? (
                        <ScenarioCard scenario={activeScenario} />
                      ) : null}
                      {view === "review" ? (
                        <>
                          <QuestionReviewList
                            questions={questions}
                            answers={answers}
                            flagged={flagged}
                            onOpenQuestion={openFromReview}
                          />
                          {onGoToSubmission ? (
                            <div className="mt-8 flex justify-end">
                              <Button
                                size="xl"
                                disabled={interactionLocked}
                                className="rounded bg-player-accent font-semibold text-player-accent-foreground hover:bg-player-accent/90"
                                onClick={onGoToSubmission}
                              >
                                {vi.exam.player.finishAndSubmit}
                              </Button>
                            </div>
                          ) : null}
                        </>
                      ) : questions.length > 0 ? (
                        <Button
                          size="xl"
                          className="mt-6 rounded bg-player-accent font-semibold text-player-accent-foreground hover:bg-player-accent/90"
                          onClick={() => goTo(0)}
                        >
                          {vi.exam.player.startFirstQuestion}
                          <ArrowRight aria-hidden />
                        </Button>
                      ) : null}
                    </section>
                  )}
                </div>
              )}
            </ContentRegion>
            {useStrip ? (
              <div className="mx-2 mb-2 flex shrink-0 items-stretch gap-1 rounded border border-border-strong bg-background p-1 shadow-xs">
                <QuestionStrip
                  className="flex-1"
                  questions={navigatorItems}
                  currentIndex={view === "question" ? index : null}
                  results={runSummaries}
                  running={pendingRuns}
                  onNavigate={goTo}
                />
                <Button
                  type="button"
                  variant={view === "review" ? "secondary" : "default"}
                  size="exam"
                  disabled={view === "review"}
                  aria-current={view === "review" ? "page" : undefined}
                  className={view === "review" ? "h-auto border-border" : "h-auto"}
                  onClick={() => navigate({ view: "review" })}
                >
                  <Check aria-hidden />
                  {vi.exam.questionsPanel.review}
                </Button>
              </div>
            ) : (
              <QuestionPager
                currentIndex={index}
                questionCount={questions.length}
                view={view}
                onGoTo={goTo}
                onViewChange={(nextView: PlayerView) =>
                  navigate({ view: nextView })
                }
              />
            )}
          </div>
          {useStrip ? null : (
            <QuestionNavigatorPanel
              className="mr-2 mb-2 hidden w-full max-w-navigator shrink-0 lg:flex"
              questions={navigatorItems}
              currentIndex={view === "question" ? index : null}
              onNavigate={goTo}
              onReview={() => navigate({ view: "review" })}
              reviewActive={view === "review"}
              timer={panelTimer}
              footer={sidebarFooter}
            />
          )}
        </div>
      </AssessmentPlayerShell>
    </div>
  );
}
