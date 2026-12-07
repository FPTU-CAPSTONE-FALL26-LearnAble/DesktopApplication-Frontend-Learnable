/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { cn } from "@/shared/ui/cn";

/** "auto" picks split view or tabs from the available width. */
export type SplitLayoutMode = "auto" | "split" | "tabs";

/**
 * Split view when the workspace is at least --container-coding-split wide
 * (render the probe from `probeRef` inside the container to measure it).
 */
export function useSplitLayout(layout: SplitLayoutMode = "auto") {
  const containerRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(true);
  useLayoutEffect(() => {
    if (layout !== "auto") return;
    const container = containerRef.current;
    const probe = probeRef.current;
    if (!container || !probe) return;
    const measure = () => setWide(container.clientWidth >= probe.offsetWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    observer.observe(probe);
    return () => observer.disconnect();
  }, [layout]);
  const split = layout === "split" || (layout === "auto" && wide);
  return { split, containerRef, probeRef };
}

/** Invisible element whose width is the split threshold; measured by useSplitLayout. */
export function SplitProbe({ probeRef }: { probeRef: RefObject<HTMLDivElement | null> }) {
  return (
    <div
      ref={probeRef}
      aria-hidden
      className="pointer-events-none invisible absolute h-0 w-(--container-coding-split)"
    />
  );
}

export interface ResizeHandleProps {
  /** "vertical": a bar between columns, value = left share. "horizontal": between rows, value = bottom share. */
  orientation: "vertical" | "horizontal";
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  areaRef: RefObject<HTMLDivElement | null>;
}

/** WAI-ARIA window splitter: arrows move by 5, Home/End jump to the limits, pointer drags. */
export function ResizeHandle({
  orientation,
  label,
  value,
  min,
  max,
  onChange,
  areaRef,
}: ResizeHandleProps) {
  const vertical = orientation === "vertical";
  const clamp = (next: number) =>
    Math.min(max, Math.max(min, Math.round(next)));
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = vertical
      ? { ArrowRight: 5, ArrowLeft: -5 }
      : { ArrowUp: 5, ArrowDown: -5 };
    let next: number | undefined;
    if (event.key in steps) next = value + steps[event.key];
    else if (event.key === "Home") next = min;
    else if (event.key === "End") next = max;
    if (next === undefined) return;
    event.preventDefault();
    onChange(clamp(next));
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const area = areaRef.current;
    if (!area) return;
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const move = (moveEvent: globalThis.PointerEvent) => {
      const rect = area.getBoundingClientRect();
      onChange(
        clamp(
          vertical
            ? ((moveEvent.clientX - rect.left) / rect.width) * 100
            : ((rect.bottom - moveEvent.clientY) / rect.height) * 100,
        ),
      );
    };
    const stop = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", stop);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", stop);
  };
  return (
    // A focusable separator is a widget (WAI-ARIA window splitter).
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      role="separator"
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      aria-orientation={orientation}
      aria-label={label}
      aria-valuenow={value}
      aria-valuetext={`${value}%`}
      aria-valuemin={min}
      aria-valuemax={max}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      className={cn(
        "relative flex shrink-0 touch-none items-center justify-center rounded after:absolute after:-inset-1.5 focus-visible:outline-3 focus-visible:outline-ring focus-visible:outline-solid",
        vertical ? "w-3 cursor-col-resize" : "h-3 cursor-row-resize",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "rounded-full bg-muted-foreground",
          vertical ? "h-12 w-1.5" : "h-1.5 w-12",
        )}
      />
    </div>
  );
}
