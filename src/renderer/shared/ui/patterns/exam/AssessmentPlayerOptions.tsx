/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { useRef, useState, type ReactNode } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Contrast,
  EyeOff,
  Keyboard,
  Send,
  ZoomIn,
} from "lucide-react";
import { Button } from "@/shared/ui/primitives/button";
import { Kbd } from "@/shared/ui/primitives/kbd";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/ui/primitives/dialog";
import { cn } from "@/shared/ui/cn";
import { vi } from "@/shared/strings/vi";
import {
  AssessmentPlayerContrastOptions,
  type ContrastOption,
} from "./AssessmentPlayerContrastOptions";
import {
  AssessmentPlayerTextSizeOptions,
  type TextScaleOption,
} from "./AssessmentPlayerTextSizeOptions";
import {
  AssessmentPlayerControlsHelp,
  type PlayerControls,
} from "./AssessmentPlayerControlsHelp";

export type PlayerSetting = "contrast" | "textSize" | "remainingTime";
/** What the options overlay shows: its menu, or one of the views the menu opens. */
export type OptionsView = "menu" | "contrast" | "textSize" | "controls";
export type { ContrastOption, TextScaleOption, PlayerControls };

export interface AssessmentPlayerOptionsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Setting whose row is shown as the current selection. */
  selectedSetting?: PlayerSetting;
  contrast?: ContrastOption;
  onContrastChange?: (contrast: ContrastOption) => void;
  textScale?: TextScaleOption;
  onTextScaleChange?: (textScale: TextScaleOption) => void;
  onGoToSubmission?: () => void;
  onSelectSetting?: (setting: PlayerSetting) => void;
  interactionLocked?: boolean;
  enabledSettings?: PlayerSetting[];
  onRestoreFocus?: () => void;
  /** The controls in force; without them the menu offers no "Keyboard and gestures" view. */
  controls?: PlayerControls;
  /** The key the host binds to open the controls view (ARIA key name, e.g. "F1"), shown beside its menu row. */
  controlsShortcut?: string;
  /** Supply with onViewChange to open the overlay on a given view. Closing returns it to the menu. */
  view?: OptionsView;
  onViewChange?: (view: OptionsView) => void;
  /**
   * The host app's own settings (for example a `Field` with a `Switch`), shown in the menu after Keyboard and gestures.
   * The shared player adds none of its own here.
   */
  hostSettings?: ReactNode;
}

/** Full-window options overlay opened from the player header. */
export function AssessmentPlayerOptions({
  open,
  onOpenChange,
  selectedSetting,
  contrast = "default",
  onContrastChange,
  textScale = 100,
  onTextScaleChange,
  onGoToSubmission,
  onSelectSetting,
  interactionLocked = false,
  enabledSettings,
  onRestoreFocus,
  controls,
  controlsShortcut,
  view: controlledView,
  onViewChange,
  hostSettings,
}: AssessmentPlayerOptionsProps) {
  const strings = vi.exam.player;
  const [localView, setLocalView] = useState<OptionsView>("menu");
  const view = controlledView ?? localView;
  const setView = (next: OptionsView) => {
    if (controlledView === undefined) setLocalView(next);
    onViewChange?.(next);
  };
  const handoff = useRef(false);
  const displaySettings = [
    { id: "contrast", label: strings.contrast, icon: Contrast },
    { id: "textSize", label: strings.textSize, icon: ZoomIn },
  ] as const;

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) setView("menu");
    onOpenChange(nextOpen);
  };

  const canOpenSetting = (id: PlayerSetting) => {
    if (enabledSettings !== undefined && !enabledSettings.includes(id)) {
      return false;
    }
    if (id === "contrast" && onContrastChange) return true;
    if (id === "textSize" && onTextScaleChange) return true;
    return Boolean(onSelectSetting);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (!handoff.current) onRestoreFocus?.();
          handoff.current = false;
        }}
        overlayClassName="bg-transparent duration-0 supports-backdrop-filter:backdrop-blur-none data-open:animate-none data-closed:animate-none"
        closeButtonSize="icon-xl"
        className="inset-0 h-dvh max-w-none grid-rows-[auto_minmax(0,1fr)] translate-x-0 translate-y-0 rounded-none bg-secondary p-4 font-sans duration-0 data-open:animate-none data-closed:animate-none sm:max-w-none sm:p-6"
      >
        {/* Back, title, and an empty column as wide as Back, so a long title stays centred and never runs under Back. */}
        <div className="mx-auto grid w-full max-w-2xl grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-2">
          {view !== "menu" ? (
            <Button
              type="button"
              variant="ghost"
              size="exam"
              aria-label={strings.backToOptions}
              onClick={() => setView("menu")}
              className="col-start-1 justify-self-start gap-1 rounded font-normal text-foreground"
            >
              <ChevronLeft aria-hidden />
              <span>{strings.options}</span>
            </Button>
          ) : null}
          <DialogTitle className="col-start-2 text-center text-xl font-semibold text-foreground">
            {view === "contrast"
              ? strings.contrast
              : view === "textSize"
                ? strings.textSize
                : view === "controls" && controls
                  ? strings.controls
                  : strings.options}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {strings.openOptions}
          </DialogDescription>
        </div>

        {view === "contrast" ? (
          <AssessmentPlayerContrastOptions
            value={contrast}
            onChange={onContrastChange}
          />
        ) : view === "textSize" ? (
          <AssessmentPlayerTextSizeOptions
            value={textScale}
            onChange={onTextScaleChange}
          />
        ) : view === "controls" && controls ? (
          <AssessmentPlayerControlsHelp controls={controls} />
        ) : (
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 font-sans">
            <Button
              size="xl"
              disabled={!onGoToSubmission || interactionLocked}
              className="min-h-[54px] justify-between rounded bg-player-accent px-5 text-base font-semibold text-player-accent-foreground hover:bg-player-accent/90"
              onClick={() => {
                handoff.current = true;
                handleOpenChange(false);
                onGoToSubmission?.();
              }}
            >
              <span className="flex items-center gap-4">
                <Send
                  aria-hidden
                  className="size-[calc(1.25rem*var(--text-scale))]"
                />
                {strings.goToSubmission}
              </span>
              <ChevronRight
                aria-hidden
                className="size-[calc(1.25rem*var(--text-scale))]"
              />
            </Button>

            <div className="divide-y divide-border rounded border border-border bg-background">
              {displaySettings.map(({ id, label, icon: Icon }) => {
                const selected = selectedSetting === id;
                const enabled = canOpenSetting(id);
                return (
                  <Button
                    key={id}
                    variant="option"
                    size="row"
                    disabled={!enabled}
                    data-selected={selected}
                    className="w-full"
                    onClick={() => {
                      if (
                        (id === "contrast" && onContrastChange) ||
                        (id === "textSize" && onTextScaleChange)
                      ) {
                        setView(id);
                        onSelectSetting?.(id);
                        return;
                      }
                      handoff.current = true;
                      handleOpenChange(false);
                      onSelectSetting?.(id);
                    }}
                  >
                    <span className="flex items-center gap-4">
                      <Icon
                        aria-hidden
                        className="size-[calc(1.25rem*var(--text-scale))] text-muted-foreground"
                      />
                      {label}
                    </span>
                    <ChevronRight
                      aria-hidden
                      className="size-[calc(1.25rem*var(--text-scale))] text-muted-foreground"
                    />
                  </Button>
                );
              })}
              {controls ? (
                <Button
                  variant="option"
                  size="row"
                  className="w-full"
                  aria-keyshortcuts={controlsShortcut}
                  onClick={() => setView("controls")}
                >
                  <span className="flex items-center gap-4">
                    <Keyboard
                      aria-hidden
                      className="size-[calc(1.25rem*var(--text-scale))] text-muted-foreground"
                    />
                    {strings.controls}
                  </span>
                  <span className="flex items-center gap-3">
                    {controlsShortcut ? (
                      <Kbd size="exam" aria-hidden>
                        {controlsShortcut}
                      </Kbd>
                    ) : null}
                    <ChevronRight
                      aria-hidden
                      className="size-[calc(1.25rem*var(--text-scale))] text-muted-foreground"
                    />
                  </span>
                </Button>
              ) : null}
            </div>

            {hostSettings ? (
              <div className="rounded border border-border bg-background px-5 py-4">
                {hostSettings}
              </div>
            ) : null}

            <Button
              variant="option-outline"
              size="row"
              disabled={!canOpenSetting("remainingTime")}
              aria-pressed={selectedSetting === "remainingTime"}
              onClick={() => {
                if (onSelectSetting && !onContrastChange && !onTextScaleChange) {
                  handleOpenChange(false);
                }
                onSelectSetting?.("remainingTime");
              }}
            >
              <span className="flex items-center gap-4">
                <EyeOff
                  aria-hidden
                  className={cn(
                    "size-[calc(1.25rem*var(--text-scale))]",
                    selectedSetting === "remainingTime"
                      ? "text-player-accent-soft-foreground"
                      : "text-muted-foreground",
                  )}
                />
                {strings.toggleRemainingTime}
              </span>
              <ChevronRight
                aria-hidden
                className={cn(
                  "size-[calc(1.25rem*var(--text-scale))]",
                  selectedSetting === "remainingTime"
                    ? "text-player-accent-soft-foreground"
                    : "text-muted-foreground",
                )}
              />
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
