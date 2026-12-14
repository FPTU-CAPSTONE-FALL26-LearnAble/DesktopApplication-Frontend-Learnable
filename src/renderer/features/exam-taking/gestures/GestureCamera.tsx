import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { Camera, ChevronUp } from "lucide-react";
import type { GestureSettings, RecognizedGesture } from "@shared/domain/gestures";
import { Button } from "@/shared/ui/primitives/button";
import { examPlayer } from "@/strings";
import type { GestureDebug } from "./model";

/** The debug readout polls at 100ms; the student progress bar polls faster for a smooth drain. */
const REFRESH_MS = 100;
const STUDENT_REFRESH_MS = 50;
/** Brief pause at 0% at the end of a cycle so the reset is clearly visible before repeating. */
const RESET_HOLD_MS = 120;

interface Readout {
  debug: GestureDebug;
  /** How long the current gesture has been seen at or above the threshold, in ms. */
  heldMs: number;
  fps: number;
}

/**
 * The camera the gesture recognizer reads. Shown as a compact, collapsible mirrored preview in the corner while
 * hand gestures are active so the student can frame their hand and see the detected gesture and confidence.
 * Hidden when gestures are off. In development (`debug` given) the preview also stays available with the
 * recognizer's full developer readout. The `<video>` element stays mounted in the same tree position across
 * visibility and collapse changes so MediaPipe never loses its stream.
 */
export function GestureCamera({ videoRef, status = null, debug, settings, cameraOn, docked = false }: {
  videoRef: RefObject<HTMLVideoElement | null>;
  /** Live recognizer state for the student-facing gesture and confidence stats. */
  status?: RefObject<GestureDebug> | null;
  debug: RefObject<GestureDebug> | null;
  settings: GestureSettings;
  cameraOn: boolean;
  /** Docked inside the exam sidebar in normal layout flow so it never overlaps question tiles or controls. */
  docked?: boolean;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const previewId = useId();
  const t = examPlayer.gestureCamera;
  const showWindow = cameraOn || debug !== null;
  const showVideo = showWindow && !collapsed;

  return (
    <aside
      aria-label={showWindow ? t.regionLabel : undefined}
      aria-hidden={showWindow ? undefined : true}
      className={
        showWindow
          ? docked
            ? "shrink-0 overflow-hidden rounded border border-border bg-background text-sm text-foreground"
            : `fixed right-2 bottom-2 z-40 overflow-hidden rounded-md border border-border bg-background text-sm text-foreground shadow-lg ${
                collapsed ? "" : debug ? "w-72" : "w-64"
              }`
          : "sr-only"
      }
    >
      {showWindow ? (
        collapsed ? (
          <Button
            type="button"
            variant="ghost"
            size="exam-compact"
            aria-expanded={false}
            aria-controls={previewId}
            aria-label={t.show}
            title={t.show}
            onClick={() => setCollapsed(false)}
            className="w-full justify-between px-3 text-base"
          >
            <span className="flex items-center gap-2">
              <Camera aria-hidden className="size-4" />
              {t.showButton}
            </span>
            <ChevronUp aria-hidden className="size-4" />
          </Button>
        ) : (
          <div className="flex items-center justify-between gap-2 border-b border-border py-1 pl-3 pr-1">
            <span className="flex items-center gap-2 text-base font-medium">
              <Camera aria-hidden className="size-4 shrink-0" />
              {debug ? "Gesture preview (development only)" : t.title}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="exam-compact"
              aria-expanded={true}
              aria-controls={previewId}
              aria-label={t.hide}
              title={t.hide}
              onClick={() => setCollapsed(true)}
              className="text-base"
            >
              {t.hideButton}
            </Button>
          </div>
        )
      ) : null}
      <div
        id={showWindow ? previewId : undefined}
        aria-hidden={!showVideo || undefined}
        className={showVideo ? undefined : "sr-only"}
      >
        <video
          ref={videoRef}
          muted
          playsInline
          aria-hidden
          className={
            showVideo
              ? docked
                ? "aspect-[16/10] max-h-44 w-full -scale-x-100 bg-muted object-cover"
                : "aspect-[4/3] w-full -scale-x-100 bg-muted object-cover"
              : "sr-only"
          }
        />
        {showVideo && debug ? (
          <DebugReadout debug={debug} settings={settings} cameraOn={cameraOn} />
        ) : showVideo && status ? (
          <StudentStats status={status} settings={settings} />
        ) : null}
      </div>
    </aside>
  );
}

interface StudentSnapshot {
  frame: GestureDebug["frame"];
  /** Elapsed ms in the active above-threshold cycle, or null when below threshold. */
  cycleElapsedMs: number | null;
}

function StudentStats({ status, settings }: {
  status: RefObject<GestureDebug>; settings: GestureSettings;
}) {
  const cycle = useRef<{ gesture: string; since: number; lastActionAt: number | null } | null>(null);
  const [snapshot, setSnapshot] = useState<StudentSnapshot>({ frame: null, cycleElapsedMs: null });

  useEffect(() => {
    const read = () => {
      const current = status.current;
      const frame = current.frame ? { ...current.frame } : null;
      const recognized = frame?.gesture ?? null;
      const hit = Boolean(recognized && frame && frame.score >= settings.minScore);
      const now = performance.now();

      if (!hit || !recognized) {
        cycle.current = null;
        setSnapshot(prev => (prev.frame === null && frame === null && prev.cycleElapsedMs === null ? prev : { frame, cycleElapsedMs: null }));
        return;
      }

      const actionAt = current.lastAction?.gesture === recognized ? current.lastAction.at : null;
      if (!cycle.current || cycle.current.gesture !== recognized) {
        cycle.current = { gesture: recognized, since: now, lastActionAt: actionAt };
      } else if (actionAt !== null && actionAt !== cycle.current.lastActionAt) {
        cycle.current = { gesture: recognized, since: now, lastActionAt: actionAt };
      }

      setSnapshot({ frame, cycleElapsedMs: Math.max(0, now - cycle.current.since) });
    };
    read();
    const timer = setInterval(read, STUDENT_REFRESH_MS);
    return () => clearInterval(timer);
  }, [status, settings.minScore]);

  const { frame, cycleElapsedMs } = snapshot;
  const t = examPlayer.gestureCamera;
  const recognized = frame?.gesture as RecognizedGesture | null | undefined;
  const gestureName = !frame?.category
    ? t.noHand
    : recognized && recognized in examPlayer.controls.gestures
      ? examPlayer.controls.gestures[recognized]
      : t.noGesture;
  const hasGesture = Boolean(recognized);
  const percent = hasGesture && frame ? Math.round(Math.max(0, Math.min(1, frame.score)) * 100) : null;
  const scoreOk = cycleElapsedMs !== null;
  const bound = recognized ? settings.bindings[recognized] : undefined;
  const actionLabel = bound ? examPlayer.controls.gestureActions[bound] : t.noAction;

  let barPercent = percent ?? 0;
  if (scoreOk) {
    const periodMs = Math.max(settings.cooldownMs, settings.holdMs, 800);
    const drainMs = Math.max(periodMs - RESET_HOLD_MS, 400);
    const phase = cycleElapsedMs % periodMs;
    barPercent = phase >= drainMs ? 0 : Math.round((1 - phase / drainMs) * 100);
  }

  return (
    <div aria-hidden className="border-t border-border px-3 py-2 text-xs tabular-nums">
      <dl className="grid grid-cols-[auto_1fr] gap-x-2.5 gap-y-1">
        <dt className="text-muted-foreground">{t.gestureLabel}</dt>
        <dd className="truncate font-medium">{gestureName}</dd>
        <dt className="text-muted-foreground">{t.confidenceLabel}</dt>
        <dd className="flex items-center gap-2">
          <span className="w-9 shrink-0 font-medium">{percent !== null ? `${percent}%` : t.noAction}</span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
            <span
              data-slot="confidence-bar"
              className={`block h-full ${barPercent === 100 ? "transition-none" : "transition-[width] duration-75"} ${scoreOk ? "bg-primary" : "bg-muted-foreground/50"}`}
              style={{ width: `${barPercent}%` }}
            />
          </span>
        </dd>
        <dt className="text-muted-foreground">{t.actionLabel}</dt>
        <dd className="truncate">{actionLabel}</dd>
      </dl>
    </div>
  );
}

function DebugReadout({ debug, settings, cameraOn }: {
  debug: RefObject<GestureDebug>; settings: GestureSettings; cameraOn: boolean;
}) {
  const [readout, setReadout] = useState<Readout | null>(null);
  const held = useRef<{ gesture: string | null; since: number }>({ gesture: null, since: 0 });
  const counted = useRef<{ frames: number; at: number } | null>(null);
  useEffect(() => {
    const timer = setInterval(() => {
      const current = debug.current;
      const frame = current.frame;
      if (!frame) return;
      const seen = frame.category && frame.score >= settings.minScore ? frame.gesture ?? frame.category : null;
      if (seen !== held.current.gesture) held.current = { gesture: seen, since: frame.at };
      const now = performance.now();
      const fps = counted.current && now > counted.current.at ? (current.frames - counted.current.frames) * 1000 / (now - counted.current.at) : 0;
      counted.current = { frames: current.frames, at: now };
      setReadout({ debug: { ...current, frame: { ...frame } }, heldMs: seen ? frame.at - held.current.since : 0, fps });
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [debug, settings.minScore]);

  if (!cameraOn) return <p aria-hidden className="px-3 py-2 text-muted-foreground">Camera off</p>;

  const frame = readout?.debug.frame ?? null;
  const lastAction = readout?.debug.lastAction ?? null;
  const bound = frame?.gesture ? settings.bindings[frame.gesture as keyof GestureSettings["bindings"]] : undefined;
  const scoreOk = frame ? frame.score >= settings.minScore : false;
  return (
    <dl aria-hidden className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 px-3 py-2 tabular-nums">
      <dt className="text-muted-foreground">Sees</dt>
      <dd>{frame?.category ?? "No hand"}{frame?.gesture ? ` (${frame.gesture})` : ""}</dd>
      <dt className="text-muted-foreground">Score</dt>
      <dd>{frame ? `${frame.score.toFixed(2)} ${scoreOk ? "≥" : "<"} ${settings.minScore}` : "—"}</dd>
      <dt className="text-muted-foreground">Held</dt>
      <dd>{`${Math.round(readout?.heldMs ?? 0)} / ${settings.holdMs} ms`}</dd>
      <dt className="text-muted-foreground">Bound to</dt>
      <dd>{bound ?? "nothing"}</dd>
      <dt className="text-muted-foreground">Hand</dt>
      <dd>{frame?.hand ?? "—"}</dd>
      <dt className="text-muted-foreground">Speed</dt>
      <dd>{frame ? `${frame.inferenceMs.toFixed(0)} ms per frame, ${Math.round(readout?.fps ?? 0)} fps` : "—"}</dd>
      <dt className="text-muted-foreground">Last action</dt>
      <dd>{lastAction ? `${lastAction.action} (${lastAction.gesture}), ${((performance.now() - lastAction.at) / 1000).toFixed(1)} s ago` : "none yet"}</dd>
      <dt className="text-muted-foreground">Rules</dt>
      <dd>{`cool-down ${settings.cooldownMs} ms${settings.requireRelease ? ", release first" : ""}`}</dd>
    </dl>
  );
}
