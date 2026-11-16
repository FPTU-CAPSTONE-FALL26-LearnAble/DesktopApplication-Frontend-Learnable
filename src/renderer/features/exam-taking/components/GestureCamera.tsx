import { useEffect, useRef, useState, type RefObject } from "react";
import type { GestureSettings } from "@shared/domain/gestures";
import type { GestureDebug } from "../hooks/useGestureInput";

/** Development builds show the preview (not in tests); VITE_GESTURE_PREVIEW=false turns it off. */
export const GESTURE_PREVIEW = import.meta.env.DEV && import.meta.env.MODE !== "test" && import.meta.env.VITE_GESTURE_PREVIEW !== "false";

/** The preview reads the latest frame this often; reading every frame would slow recognition down. */
const REFRESH_MS = 100;

interface Readout {
  debug: GestureDebug;
  /** How long the current gesture has been seen at or above the threshold, in ms. */
  heldMs: number;
  fps: number;
}

/**
 * The camera the gesture recognizer reads. In an exam it is hidden. In development (`debug` given) it is a small
 * mirrored preview in the corner with what the recognizer sees: the pose, its score against the threshold, how long it
 * has been held against the hold time, the hand, recognition time and the last action. The preview is for developers
 * only, so it is hidden from assistive technology.
 */
export function GestureCamera({ videoRef, debug, settings, cameraOn }: {
  videoRef: RefObject<HTMLVideoElement | null>;
  debug: RefObject<GestureDebug> | null;
  settings: GestureSettings;
  cameraOn: boolean;
}) {
  if (!debug) return <video ref={videoRef} muted playsInline aria-hidden className="sr-only" />;
  return <DebugPreview videoRef={videoRef} debug={debug} settings={settings} cameraOn={cameraOn} />;
}

function DebugPreview({ videoRef, debug, settings, cameraOn }: {
  videoRef: RefObject<HTMLVideoElement | null>; debug: RefObject<GestureDebug>; settings: GestureSettings; cameraOn: boolean;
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

  const frame = readout?.debug.frame ?? null;
  const lastAction = readout?.debug.lastAction ?? null;
  const bound = frame?.gesture ? settings.bindings[frame.gesture as keyof GestureSettings["bindings"]] : undefined;
  const scoreOk = frame ? frame.score >= settings.minScore : false;
  return (
    <aside aria-hidden className="fixed bottom-4 left-4 z-50 w-72 overflow-hidden rounded-md border border-border bg-background text-sm text-foreground shadow-lg">
      <p className="border-b border-border px-3 py-1 font-medium">Gesture preview (development only)</p>
      <video ref={videoRef} muted playsInline className="aspect-[4/3] w-full -scale-x-100 bg-muted object-cover" />
      {!cameraOn ? <p className="px-3 py-2 text-muted-foreground">Camera off</p> : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 px-3 py-2 tabular-nums">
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
      )}
    </aside>
  );
}
