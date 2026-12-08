import { useCallback, useEffect, useRef, useState } from "react";
import { Switch } from "@/shared/ui/primitives";
import { OutOfFrameNotice, usePresenceMonitor } from "@/features/exam-taking";
import { startPresenceWatch, type PresenceWatchOptions } from "@/lib/vision/presenceWatch";

/**
 * Dev only: MSG16 with the real camera and face model, without sitting an exam. Shows the live count, and can pretend
 * the frame is empty so the warning can be shown without leaving the desk.
 */
export function PresenceDemoRoute() {
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [pretendEmpty, setPretendEmpty] = useState(false);
  const pretend = useRef(false);
  pretend.current = pretendEmpty;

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
      options.onSample(pretend.current ? 0 : persons, now);
    },
  }), []);
  const { away } = usePresenceMonitor({ deviceId, enabled: deviceId !== null, start });

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 p-8">
      <h1 className="text-2xl font-semibold">Out of camera frame (MSG16)</h1>
      <OutOfFrameNotice away={away} />
      <p>Camera: {error ?? (deviceId ? "on" : "opening…")}</p>
      <p>People the camera sees: <strong>{count ?? "—"}</strong></p>
      <p>State: <strong>{away ? "Out of frame" : "In frame"}</strong></p>
      <label className="flex items-center gap-3">
        <Switch checked={pretendEmpty} onCheckedChange={setPretendEmpty} />
        Pretend no one is in frame
      </label>
      <p className="text-muted-foreground">The warning comes after 5 seconds with no one in frame, repeats every 30 seconds,
        and clears after 2 seconds back in frame.</p>
    </main>
  );
}
