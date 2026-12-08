import { useEffect, useState } from "react";
import { announce } from "@/shared/a11y/announcer";
import { cues } from "@/lib/audio/cues";
import { createDebugLogger } from "@/lib/debug";
import { startPresenceWatch, type PresenceWatch, type PresenceWatchOptions } from "@/lib/vision/presenceWatch";
import { examPlayer } from "@/strings";
import { createPresenceTracker, type PresenceTrackerOptions } from "./presenceTracker";

const log = createDebugLogger("presence");

/**
 * MSG16: while the attempt is open and the device check passed a camera, tells the student when they have left the
 * camera frame ("Please return to the camera frame."), again every so often while they stay out, and once when they
 * are back. Spoken through announce(), so a screen reader and the app's own read-aloud both say it, with the warning
 * tone; `away` drives the on-screen notice.
 *
 * Not logged to the exam service: its activity log accepts only its own event codes and has none for presence.
 * When the face model or the camera cannot be opened, this stays silent; the exam goes on.
 */
export function usePresenceMonitor({ deviceId, enabled, start = startPresenceWatch, tracker: trackerOptions }: {
  deviceId: string | null;
  enabled: boolean;
  start?: (options: PresenceWatchOptions) => Promise<PresenceWatch>;
  tracker?: PresenceTrackerOptions;
}): { away: boolean } {
  const [away, setAway] = useState(false);
  const active = enabled && deviceId !== null;

  useEffect(() => {
    if (!active || deviceId === null) {
      setAway(false);
      return;
    }
    let stopped = false;
    let watch: PresenceWatch | null = null;
    const tracker = createPresenceTracker(trackerOptions);
    start({
      deviceId,
      onSample(persons, now) {
        if (stopped) return;
        const change = tracker.sample(persons, now);
        if (change === "away" || change === "remind") {
          setAway(true);
          cues.play("warning");
          announce(examPlayer.outOfFrame, { assertive: true });
        } else if (change === "back") {
          setAway(false);
          announce(examPlayer.backInFrame);
        }
      },
    }).then(
      opened => {
        if (stopped) opened.stop();
        else watch = opened;
      },
      error => log("could not start", error),
    );
    return () => {
      stopped = true;
      watch?.stop();
      setAway(false);
    };
    // trackerOptions is left out on purpose: its timings are fixed for the life of the screen.
  }, [active, deviceId, start]);

  return { away };
}
