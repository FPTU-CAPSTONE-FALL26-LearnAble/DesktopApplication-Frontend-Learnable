/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/shared/ui/primitives/button";
import { vi } from "@/shared/strings/vi";
import type { PlayerView } from "./assessment-player-types";

export interface QuestionPagerProps {
  currentIndex: number;
  questionCount: number;
  view: PlayerView;
  onGoTo: (index: number) => void;
  onViewChange: (view: "contents" | "review") => void;
}

/**
 * Previous/Next for the assessment player, floating at the bottom-right of the
 * question. Previous on the first question opens Contents; Next on the last
 * opens Review. The per-question grid lives in QuestionNavigatorPanel.
 */
export function QuestionPager({
  currentIndex,
  questionCount,
  view,
  onGoTo,
  onViewChange,
}: QuestionPagerProps) {
  const strings = vi.exam.player;
  return (
    <div className="relative shrink-0">
      <nav
        aria-label={strings.previousNext}
        className="absolute bottom-[calc(100%+2rem)] right-10 z-30 flex gap-1.5 [&_[data-slot=button]]:rounded!"
      >
        <Button
          variant="outline-strong"
          size="xl"
          className="rounded"
          disabled={view === "contents"}
          onClick={() => {
            if (view === "review") {
              onGoTo(questionCount - 1);
            } else if (currentIndex === 0) {
              onViewChange("contents");
            } else {
              onGoTo(currentIndex - 1);
            }
          }}
        >
          <ChevronLeft aria-hidden />
          <span>{strings.previous}</span>
        </Button>
        <Button
          variant="outline-strong"
          size="xl"
          className="rounded"
          disabled={view === "review"}
          onClick={() => {
            if (view === "contents") {
              onGoTo(0);
            } else if (currentIndex === questionCount - 1) {
              onViewChange("review");
            } else {
              onGoTo(currentIndex + 1);
            }
          }}
        >
          <span>{strings.next}</span>
          <ChevronRight aria-hidden />
        </Button>
      </nav>
    </div>
  );
}
