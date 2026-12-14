/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import {
  Bookmark,
  Code2,
  Columns2,
  Eye,
  EyeOff,
  FileText,
  LoaderCircle,
  Network,
  PenLine,
  Rows2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/shared/ui/primitives/button";
import { Kbd, KbdGroup } from "@/shared/ui/primitives/kbd";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shared/ui/primitives/tabs";
import { cn } from "@/shared/ui/cn";
import { announce } from "@/shared/a11y/announcer";
import { vi } from "@/shared/strings/vi";
import {
  CodeEditor,
  type CodeEditorHandle,
  type CodeEditorPosition,
} from "./CodeEditor";
import { LimitedMarkdown } from "./LimitedMarkdown";
import type { PlantUmlRenderer } from "./plantUmlRender";
import {
  ResizeHandle,
  SplitProbe,
  useSplitLayout,
  type SplitLayoutMode,
} from "./SplitLayout";

/** Requirements beside the answer, or above it. */
export type PlantUmlArrangement = "side" | "stacked";

export interface PlantUmlWorkspaceProps {
  questionNumber: number;
  questionCount: number;
  /** Requirements in limited Markdown. */
  prompt: string;
  stemLang?: string;
  image?: { src: string; alt: string };
  /** Saved PlantUML source; undefined when nothing is saved. */
  code: string | undefined;
  /** Debounced; the source exactly as typed, "" when cleared. */
  onCodeChange: (code: string) => void;
  /** Draws the diagram. Without it the workspace still takes the answer, with no preview. */
  onRender?: PlantUmlRenderer;
  flagged?: boolean;
  onToggleFlag?: () => void;
  disabled?: boolean;
  layout?: SplitLayoutMode;
  defaultArrangement?: PlantUmlArrangement;
  className?: string;
}

export const SAVE_DELAY_MS = 1000;
/** Pause after typing before the preview redraws on its own. */
export const RENDER_DELAY_MS = 800;
const ZOOM_STEPS = [50, 75, 100, 125, 150, 200, 300];

type Tab = "requirements" | "code" | "diagram";

type Drawing =
  | { kind: "idle" }
  | { kind: "drawing" }
  | { kind: "drawn" }
  | { kind: "error"; line: number | null; message: string }
  | { kind: "unavailable" };

function SectionHeader({
  icon,
  headingId,
  children,
  hiddenHeading,
  trailing,
  headingLabelledBy,
}: {
  icon: ReactNode;
  headingId: string;
  children: ReactNode;
  hiddenHeading?: boolean;
  trailing?: ReactNode;
  headingLabelledBy?: string;
}) {
  return (
    <div
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-muted/40 px-3",
        hiddenHeading && !trailing && "sr-only",
      )}
    >
      {hiddenHeading ? null : (
        <span aria-hidden className="flex">
          {icon}
        </span>
      )}
      <h2
        id={headingId}
        tabIndex={-1}
        aria-labelledby={headingLabelledBy}
        className={cn(
          "min-h-10 content-center text-base font-semibold",
          hiddenHeading && "sr-only",
        )}
      >
        {children}
      </h2>
      {trailing}
    </div>
  );
}

const lineCount = (text: string) => text.split("\n").length;

/**
 * Body of a PlantUML essay question: the requirements, a code editor and a
 * diagram preview drawn by the host's renderer. The code is the answer; the
 * preview is a visual aid that can be switched off and never blocks saving.
 * Split view (requirements beside or above the answer) when there is room,
 * tabs when there is not; DOM order is requirements → code → diagram.
 */
export function PlantUmlWorkspace({
  questionNumber,
  questionCount,
  prompt,
  stemLang,
  image,
  code,
  onCodeChange,
  onRender,
  flagged = false,
  onToggleFlag,
  disabled = false,
  layout = "auto",
  defaultArrangement = "side",
  className,
}: PlantUmlWorkspaceProps) {
  const strings = vi.exam.plantUml;
  const id = useId();
  const ids = {
    position: `${id}-position`,
    requirements: `${id}-requirements`,
    code: `${id}-code`,
    diagram: `${id}-diagram`,
    help: `${id}-help`,
  };
  const { split, containerRef, probeRef } = useSplitLayout(layout);
  const [tab, setTab] = useState<Tab>("requirements");
  const [arrangement, setArrangement] =
    useState<PlantUmlArrangement>(defaultArrangement);
  const [previewOn, setPreviewOn] = useState(true);

  const initialCode = useRef(code ?? "").current;
  const codeRef = useRef(initialCode);
  const [currentCode, setCurrentCode] = useState(initialCode);
  const [position, setPosition] = useState<CodeEditorPosition>({
    line: 1,
    column: 1,
    indent: 0,
  });
  const editorRef = useRef<CodeEditorHandle>(null);

  // Saving: debounced, flushed on unmount.
  const saveTimer = useRef<number | undefined>(undefined);
  const pendingSave = useRef(false);
  const onCodeChangeRef = useRef(onCodeChange);
  onCodeChangeRef.current = onCodeChange;
  const flush = useCallback(() => {
    window.clearTimeout(saveTimer.current);
    if (!pendingSave.current) return;
    pendingSave.current = false;
    onCodeChangeRef.current(codeRef.current);
  }, []);
  useEffect(() => flush, [flush]);

  // Drawing: the last good diagram stays until a newer one replaces it.
  const [drawing, setDrawing] = useState<Drawing>({ kind: "idle" });
  const [diagram, setDiagram] = useState<{ url: string; source: string } | null>(
    null,
  );
  const diagramUrl = useRef<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const renderTimer = useRef<number | undefined>(undefined);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort();
      window.clearTimeout(renderTimer.current);
      if (diagramUrl.current) URL.revokeObjectURL(diagramUrl.current);
    };
  }, []);

  const draw = async (spoken: boolean) => {
    window.clearTimeout(renderTimer.current);
    if (!onRender || !previewOn) return;
    const source = codeRef.current;
    controller.current?.abort();
    if (source.trim() === "") {
      setDrawing({ kind: "idle" });
      return;
    }
    const current = new AbortController();
    controller.current = current;
    setDrawing({ kind: "drawing" });
    let result;
    try {
      result = await onRender(source, current.signal);
    } catch {
      if (current.signal.aborted || !mounted.current) return;
      result = { status: "unavailable" } as const;
    }
    if (current.signal.aborted || !mounted.current) return;
    if (result.status === "ok") {
      const url = URL.createObjectURL(result.svg);
      if (diagramUrl.current) URL.revokeObjectURL(diagramUrl.current);
      diagramUrl.current = url;
      setDiagram({ url, source });
      setDrawing({ kind: "drawn" });
      if (spoken) announce(strings.drawn);
    } else if (result.status === "error") {
      setDrawing({ kind: "error", line: result.line, message: result.message });
      if (spoken) announce(strings.errorAt(result.line, result.message));
    } else {
      setDrawing({ kind: "unavailable" });
      if (spoken) announce(strings.unavailable);
    }
  };
  const drawRef = useRef(draw);
  drawRef.current = draw;

  // First visit: draw what is already saved.
  useEffect(() => {
    void drawRef.current(false);
  }, [previewOn]);

  const handleChange = (next: string) => {
    codeRef.current = next;
    setCurrentCode(next);
    pendingSave.current = true;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(flush, SAVE_DELAY_MS);
    window.clearTimeout(renderTimer.current);
    renderTimer.current = window.setTimeout(
      () => void drawRef.current(false),
      RENDER_DELAY_MS,
    );
  };

  // Ctrl+Enter draws from anywhere in the question, not only the editor.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        void drawRef.current(true);
      }
    };
    container.addEventListener("keydown", onKeyDown);
    return () => container.removeEventListener("keydown", onKeyDown);
  }, [containerRef]);

  const errors =
    drawing.kind === "error" && drawing.line
      ? [{ line: drawing.line, message: drawing.message || strings.errorAt(drawing.line, "") }]
      : [];
  const goToLine = (line: number) => {
    if (!split) setTab("code");
    window.requestAnimationFrame(() => editorRef.current?.goToLine(line));
  };

  const outdated = diagram !== null && diagram.source !== currentCode;
  const drawingNow = drawing.kind === "drawing";

  // Zoom: null fits the diagram to the pane's width.
  const [zoom, setZoom] = useState<number | null>(null);
  const [naturalWidth, setNaturalWidth] = useState(0);
  const stepZoom = (direction: 1 | -1) => {
    const current = zoom ?? 100;
    const next =
      direction === 1
        ? ZOOM_STEPS.find((step) => step > current)
        : [...ZOOM_STEPS].reverse().find((step) => step < current);
    if (next !== undefined) setZoom(next);
  };

  // Split view only: requirements share, and the diagram's share of the answer.
  const [requirementsShare, setRequirementsShare] = useState(40);
  const [diagramShare, setDiagramShare] = useState(45);
  const outerRef = useRef<HTMLDivElement>(null);
  const answerRef = useRef<HTMLDivElement>(null);

  const positionLabel = (
    <span id={ids.position} className="text-sm text-muted-foreground">
      {vi.exam.questionPosition(questionNumber, questionCount)} ·{" "}
      {strings.kindTitle}
    </span>
  );

  const flagButton = onToggleFlag ? (
    <Button
      type="button"
      variant="question-action"
      size="exam"
      aria-pressed={flagged}
      disabled={disabled}
      onClick={onToggleFlag}
    >
      <Bookmark
        aria-hidden
        className={cn(
          "size-[calc(1rem*var(--text-scale))]",
          flagged && "fill-current",
        )}
      />
      <span>{vi.exam.flagQuestion}</span>
    </Button>
  ) : null;

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      {split ? (
        <div role="group" aria-label={strings.layout} className="flex gap-1">
          <Button
            type="button"
            variant="outline"
            size="exam"
            aria-pressed={arrangement === "side"}
            onClick={() => setArrangement("side")}
          >
            <Columns2 aria-hidden />
            {strings.sideBySide}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="exam"
            aria-pressed={arrangement === "stacked"}
            onClick={() => setArrangement("stacked")}
          >
            <Rows2 aria-hidden />
            {strings.stacked}
          </Button>
        </div>
      ) : null}
      {onRender ? (
        <>
          <Button
            type="button"
            variant="outline"
            size="exam"
            aria-pressed={previewOn}
            onClick={() => {
              setPreviewOn((value) => !value);
              if (previewOn) controller.current?.abort();
            }}
          >
            {previewOn ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
            {strings.preview}
          </Button>
          <Button
            type="button"
            size="exam"
            aria-disabled={drawingNow || !previewOn}
            aria-keyshortcuts="Control+Enter"
            onClick={() => {
              if (!drawingNow && previewOn) void draw(true);
            }}
          >
            {drawingNow ? (
              <LoaderCircle aria-hidden className="motion-safe:animate-spin" />
            ) : (
              <PenLine aria-hidden />
            )}
            {drawingNow ? strings.drawing : strings.draw}
            <span aria-hidden className="text-sm">
              {strings.drawShortcut}
            </span>
          </Button>
        </>
      ) : null}
    </div>
  );

  const requirements = (
    <section
      aria-labelledby={ids.requirements}
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded border border-border-strong bg-card"
    >
      <SectionHeader
        icon={<FileText className="size-4" />}
        headingId={ids.requirements}
        headingLabelledBy={`${ids.position} ${ids.requirements}`}
        hiddenHeading={!split}
        trailing={
          split ? (
            <div className="ml-auto flex flex-wrap items-center gap-2 py-1">
              {positionLabel}
              {flagButton}
            </div>
          ) : undefined
        }
      >
        {strings.requirements}
      </SectionHeader>
      {/* Focusable so keyboard users can scroll a long statement (WCAG 2.1.1). */}
      <div
        role="group"
        aria-labelledby={ids.requirements}
        // A scrollable area must be focusable to be scrolled by keyboard.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        className="flex min-h-0 flex-col gap-4 overflow-y-auto px-5 pt-4 pb-6 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring focus-visible:outline-solid"
      >
        {image ? (
          <img
            src={image.src}
            alt={image.alt}
            className="max-w-full self-start rounded border border-border"
          />
        ) : null}
        <LimitedMarkdown
          source={prompt}
          lang={stemLang}
          className="text-base leading-relaxed"
        />
      </div>
    </section>
  );

  const codeSection = (
    <section
      aria-labelledby={ids.code}
      className="flex min-h-[12rem] flex-1 flex-col overflow-hidden rounded border border-border-strong bg-card"
    >
      <SectionHeader
        icon={<Code2 className="size-4" />}
        headingId={ids.code}
        hiddenHeading={!split}
      >
        {strings.code}
      </SectionHeader>
      <CodeEditor
        ref={editorRef}
        initialValue={codeRef.current}
        label={strings.editorLabel}
        describedBy={ids.help}
        readOnly={disabled}
        language="plain"
        errors={errors}
        onChange={handleChange}
        onPositionChange={setPosition}
        onRun={() => void draw(true)}
        onSpeakPosition={() =>
          announce(
            strings.status(position.line, position.column, lineCount(currentCode)),
          )
        }
        onSpeakError={(error) => announce(strings.errorAt(error.line, error.message))}
        className="flex-1"
      />
      <div className="flex shrink-0 flex-col gap-2 border-t border-border px-4 py-2 text-sm text-muted-foreground">
        <span id={ids.help} className="sr-only">
          {strings.editorHelp} {onRender ? strings.shortcutsHelp : null}
        </span>
        <ul aria-hidden className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {strings.shortcuts.map((shortcut) => (
            <li key={shortcut.label} className="flex items-center gap-1.5">
              {shortcut.keys.map((chord, index) => (
                <span key={index} className="flex items-center gap-1.5">
                  {index > 0 ? <span>{strings.then}</span> : null}
                  <KbdGroup>
                    {chord.map((key) => (
                      <Kbd key={key}>{key}</Kbd>
                    ))}
                  </KbdGroup>
                </span>
              ))}
              <span>{shortcut.label}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="tabular-nums">
            {strings.status(position.line, position.column, lineCount(currentCode))}
          </span>
          <div className="ml-auto">{toolbar}</div>
        </div>
      </div>
    </section>
  );

  const diagramMessage = !onRender
    ? strings.noRenderer
    : !previewOn
      ? strings.previewOff
      : drawing.kind === "unavailable"
        ? strings.unavailable
        : !diagram && currentCode.trim() === ""
          ? strings.empty
          : null;

  const diagramSection = (
    <section
      aria-labelledby={ids.diagram}
      aria-busy={drawingNow}
      className="flex min-h-[10rem] flex-1 flex-col overflow-hidden rounded border border-border-strong bg-card"
    >
      <SectionHeader
        icon={<Network className="size-4" />}
        headingId={ids.diagram}
        hiddenHeading={!split}
        trailing={
          diagram && previewOn ? (
            <div
              role="group"
              aria-label={strings.diagram}
              className="ml-auto flex items-center gap-1 py-1"
            >
              <Button
                type="button"
                variant="ghost"
                size="icon-exam"
                aria-label={strings.zoomOut}
                aria-disabled={(zoom ?? 100) <= ZOOM_STEPS[0]}
                onClick={() => stepZoom(-1)}
              >
                <ZoomOut aria-hidden />
              </Button>
              <span className="min-w-12 text-center text-sm tabular-nums">
                {strings.zoomLevel(zoom)}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-exam"
                aria-label={strings.zoomIn}
                aria-disabled={(zoom ?? 100) >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
                onClick={() => stepZoom(1)}
              >
                <ZoomIn aria-hidden />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="exam"
                aria-pressed={zoom === null}
                onClick={() => setZoom(null)}
              >
                {strings.zoomFit}
              </Button>
            </div>
          ) : undefined
        }
      >
        {strings.diagram}
      </SectionHeader>
      {/* Focusable so keyboard users can scroll/pan a zoomed diagram (WCAG 2.1.1). */}
      <div
        role="group"
        aria-labelledby={ids.diagram}
        // A scrollable area must be focusable to be scrolled by keyboard.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-4 pt-3 pb-4 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring focus-visible:outline-solid"
      >
        {diagramMessage ? (
          <p className="text-base text-muted-foreground">{diagramMessage}</p>
        ) : null}
        {previewOn && drawing.kind === "error" ? (
          <div className="flex flex-wrap items-center gap-3 rounded border border-destructive px-3 py-2">
            <p className="text-base">{strings.errorAt(drawing.line, drawing.message)}</p>
            {drawing.line ? (
              <Button
                type="button"
                variant="outline"
                size="exam"
                onClick={() => goToLine(drawing.line ?? 1)}
              >
                {strings.goToLine(drawing.line)}
              </Button>
            ) : null}
          </div>
        ) : null}
        {previewOn && diagram ? (
          <>
            {outdated ? (
              <p className="text-sm text-muted-foreground">{strings.outdated}</p>
            ) : null}
            {/* A white card keeps the diagram's own colours legible in every theme. */}
            <div className="self-start rounded border border-border bg-white p-2">
              <img
                src={diagram.url}
                alt={strings.imageAlt(outdated)}
                onLoad={(event) => setNaturalWidth(event.currentTarget.naturalWidth)}
                className={cn("block", zoom === null && "max-w-full", outdated && "opacity-60")}
                style={
                  zoom !== null && naturalWidth
                    ? { width: `${(naturalWidth * zoom) / 100}px`, maxWidth: "none" }
                    : undefined
                }
              />
            </div>
          </>
        ) : null}
      </div>
    </section>
  );

  const pane = (share: number, node: ReactNode, ref?: Ref<HTMLDivElement>) => (
    <div
      ref={ref}
      className="flex min-h-0 min-w-0 flex-col"
      style={{ flex: `${share} 1 0` }}
    >
      {node}
    </div>
  );

  const stacked = arrangement === "stacked";
  const answer = (
    <div
      ref={answerRef}
      className={cn("flex min-h-0 min-w-0", stacked ? "flex-row" : "flex-col")}
      style={{ flex: `${100 - requirementsShare} 1 0` }}
    >
      {pane(previewOn ? 100 - diagramShare : 100, codeSection)}
      {previewOn ? (
        <>
          <ResizeHandle
            orientation={stacked ? "vertical" : "horizontal"}
            label={strings.resizeDiagram}
            // Vertical: left (code) share. Horizontal: bottom (diagram) share.
            value={stacked ? 100 - diagramShare : diagramShare}
            min={stacked ? 35 : 20}
            max={stacked ? 80 : 65}
            onChange={(value) => setDiagramShare(stacked ? 100 - value : value)}
            areaRef={answerRef}
          />
          {pane(diagramShare, diagramSection)}
        </>
      ) : null}
    </div>
  );

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label={strings.workspaceLabel}
      className={cn("relative flex min-h-0 flex-1 flex-col gap-2", className)}
    >
      <SplitProbe probeRef={probeRef} />
      {split ? (
        <div
          ref={outerRef}
          className={cn("flex min-h-0 flex-1", stacked ? "flex-col" : "flex-row")}
        >
          {pane(requirementsShare, requirements)}
          <ResizeHandle
            orientation={stacked ? "horizontal" : "vertical"}
            label={strings.resizeRequirements}
            // Vertical: left (requirements) share. Horizontal: bottom (answer) share.
            value={stacked ? 100 - requirementsShare : requirementsShare}
            min={stacked ? 40 : 25}
            max={stacked ? 80 : 60}
            onChange={(value) =>
              setRequirementsShare(stacked ? 100 - value : value)
            }
            areaRef={outerRef}
          />
          {answer}
        </div>
      ) : (
        <Tabs
          value={tab}
          onValueChange={(value) => setTab(value as Tab)}
          className="min-h-0 flex-1"
        >
          <div className="flex flex-col gap-2 rounded border border-border-strong bg-card p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {positionLabel}
              {flagButton}
            </div>
            <TabsList
              variant="line"
              aria-label={strings.workspaceLabel}
              className="h-auto w-full flex-wrap justify-start"
            >
              <TabsTrigger value="requirements" className="min-h-11 flex-none">
                {strings.requirements}
              </TabsTrigger>
              <TabsTrigger value="code" className="min-h-11 flex-none">
                {strings.code}
              </TabsTrigger>
              <TabsTrigger value="diagram" className="min-h-11 flex-none">
                {drawing.kind === "error"
                  ? `${strings.diagram} · ${strings.errorAt(drawing.line, "")}`
                  : strings.diagram}
              </TabsTrigger>
            </TabsList>
          </div>
          {/* Panels stay mounted so the editor keeps its undo history across tabs.
              tabIndex={-1} avoids a double Tab stop before the inner scrollable pane / editor. */}
          <TabsContent
            value="requirements"
            forceMount
            tabIndex={-1}
            className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
          >
            {requirements}
          </TabsContent>
          <TabsContent
            value="code"
            forceMount
            tabIndex={-1}
            className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
          >
            {codeSection}
          </TabsContent>
          <TabsContent
            value="diagram"
            forceMount
            tabIndex={-1}
            className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
          >
            {diagramSection}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
