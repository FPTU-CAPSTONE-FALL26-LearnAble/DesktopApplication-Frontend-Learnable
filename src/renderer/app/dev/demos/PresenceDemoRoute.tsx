import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/shared/ui/primitives";
import { PresenceNotice, usePresenceMonitor } from "@/features/exam-taking";
import { startPresenceWatch, type PresenceWatchOptions } from "@/lib/vision/presenceWatch";

type Pretend = "camera" | "empty" | "crowded";
const PRETEND: Record<Pretend, { label: string; count: (seen: number) => number }> = {
  camera: { label: "Use the camera", count: seen => seen },
  empty: { label: "Pretend no one is in frame", count: () => 0 },
  crowded: { label: "Pretend two people are in frame", count: () => 2 },
};

/**
 * Dev only: the presence warnings with the real camera and face model, without sitting an exam. Shows the live count,
 * and can pretend the frame is empty or crowded so each warning can be shown without moving.
 */
export function PresenceDemoRoute() {
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [pretend, setPretend] = useState<Pretend>("camera");
  const pretendRef = useRef(pretend);
  pretendRef.current = pretend;

  useEffect(() => {
    navigator.mediaDevices.getUserMedia({ video: true }).then(async stream => {
      stream.getTracks().forEach(track => track.stop());
      const cameras = (await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === "videoinput");
      if (cameras[0]) setDeviceId(cameras[0].deviceId);
      else setError("No camera found.");
    }, (reason: unknown) => setError(String(reason)));
  }, []);

  const start = useCallback((options: PresenceWatchOptions) => startPresenceWatch({
    ...options,
    onSample(persons, now) {
      setCount(persons);
      options.onSample(PRETEND[pretendRef.current].count(persons), now);
    },
  }), []);
  const state = usePresenceMonitor({ deviceId, enabled: deviceId !== null, start });

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 p-8">
      <h1 className="text-2xl font-semibold">Person presence (MSG16, another person)</h1>
      <PresenceNotice state={state} />
      <p>Camera: {error ?? (deviceId ? "on" : "opening…")}</p>
      <p>People the camera sees: <strong>{count ?? "—"}</strong></p>
      <p>State: <strong>{state.away ? "Out of frame" : state.crowded ? "Another person in frame" : "Only the student in frame"}</strong></p>
      <div role="group" aria-label="Camera input" className="flex flex-wrap gap-2">
        {(Object.keys(PRETEND) as Pretend[]).map(key => (
          <Button key={key} variant={pretend === key ? "default" : "outline"} aria-pressed={pretend === key}
            onClick={() => setPretend(key)}>{PRETEND[key].label}</Button>
        ))}
      </div>
      <p className="text-muted-foreground">Out of frame is said after 5 seconds with no one in frame; another person after 3
        seconds with more than one. Each repeats every 30 seconds and clears after 2 seconds back to one person.</p>
    </main>
  );
}
