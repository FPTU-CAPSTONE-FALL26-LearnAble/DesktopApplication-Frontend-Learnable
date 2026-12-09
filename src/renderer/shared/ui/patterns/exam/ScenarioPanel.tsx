/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { useEffect, useId, useRef } from "react";
import { BookOpen, X } from "lucide-react";
import { Button } from "@/shared/ui/primitives/button";
import { cn } from "@/shared/ui/cn";
import { vi } from "@/shared/strings/vi";
import type { PlayerScenario } from "./assessment-player-types";

export function hasScenarioContent(
  scenario: PlayerScenario | null | undefined,
): scenario is PlayerScenario {
  return Boolean(scenario?.content?.trim() || scenario?.instructions?.trim());
}

function ScenarioBody({
  scenario,
  headingLevel = "h3",
}: {
  scenario: PlayerScenario;
  headingLevel?: "h3" | "h4";
}) {
  const strings = vi.exam.player;
  const SubHeading = headingLevel;
  const content = scenario.content?.trim();
  const instructions = scenario.instructions?.trim();

  return (
    <div className="flex flex-col gap-4">
      {scenario.audio ? <div>{scenario.audio}</div> : null}
      {instructions ? (
        <div className="flex flex-col gap-1.5 rounded border border-border bg-muted/40 p-3">
          <SubHeading className="text-sm font-semibold text-foreground">
            {strings.scenarioInstructions}
          </SubHeading>
          <p className="whitespace-pre-wrap text-base leading-relaxed text-foreground">
            {instructions}
          </p>
        </div>
      ) : null}
      {content ? (
        <p className="whitespace-pre-wrap text-base leading-relaxed text-foreground">
          {content}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Inline shared scenario card shown on the Contents screen before the question
 * list so the student reads the exam context first.
 */
export function ScenarioCard({
  scenario,
  className,
}: {
  scenario: PlayerScenario;
  className?: string;
}) {
  const headingId = useId();
  const strings = vi.exam.player;

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "mt-6 flex flex-col gap-4 rounded border border-border bg-card p-5",
        className,
      )}
    >
      <div className="flex items-center gap-2 border-b border-border pb-3">
        <BookOpen aria-hidden className="size-5 shrink-0 text-primary" />
        <h3 id={headingId} className="text-lg font-semibold text-foreground">
          {strings.scenarioHeading}
        </h3>
      </div>
      <ScenarioBody scenario={scenario} headingLevel="h4" />
    </section>
  );
}

/**
 * Non-modal docked scenario panel shown beside (or above on narrow viewports)
 * the active question so the student can read the shared context while typing
 * an essay or PlantUML diagram without losing their place.
 */
export function ScenarioSidebar({
  id,
  scenario,
  onClose,
  className,
}: {
  id: string;
  scenario: PlayerScenario;
  onClose: () => void;
  className?: string;
}) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const strings = vi.exam.player;

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <aside
      id={id}
      aria-labelledby={headingId}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
      className={cn(
        "mx-2 mb-2 flex max-h-[42vh] shrink-0 flex-col overflow-hidden rounded border border-border-strong bg-background lg:mr-0 lg:max-h-none lg:w-[min(28rem,38vw)]",
        className,
      )}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <BookOpen aria-hidden className="size-4 shrink-0 text-primary" />
          <h2
            ref={headingRef}
            id={headingId}
            tabIndex={-1}
            className="truncate text-base font-semibold text-foreground focus-visible:outline-3 focus-visible:outline-ring focus-visible:outline-solid"
          >
            {strings.scenarioHeading}
          </h2>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-exam"
          aria-label={strings.closeScenario}
          onClick={onClose}
        >
          <X aria-hidden className="size-4" />
        </Button>
      </div>
      {/* Focusable so keyboard users can scroll a long scenario (WCAG 2.1.1). */}
      <div
        role="group"
        aria-labelledby={headingId}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring focus-visible:outline-solid"
      >
        <ScenarioBody scenario={scenario} headingLevel="h3" />
      </div>
    </aside>
  );
}
