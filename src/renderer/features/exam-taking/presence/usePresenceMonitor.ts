import { useEffect, useState } from "react";
import { announce } from "@/shared/a11y/announcer";
import { cues } from "@/lib/audio/cues";
import { createDebugLogger } from "@/lib/debug";
import { startPresenceWatch, type PresenceWatch, type PresenceWatchOptions } from "@/lib/vision/presenceWatch";
import { examPlayer } from "@/strings";
import { createPresenceTracker, type PresenceChange, type PresenceTrackerOptions } from "./presenceTracker";

const log = createDebugLogger("presence");

export interface PresenceState {
  /** The camera has seen no one for a while (MSG16). */
  away: boolean;
  /** The camera has seen more than one person for a while. */
  crowded: boolean;
}

const CLEAR: PresenceState = { away: false, crowded: false };

/** What the student hears for each change. Starting and reminding are assertive, with the warning tone. */
const SPEECH: Record<PresenceChange["condition"], { warn: string; clear: string }> = {
  away: { warn: examPlayer.outOfFrame, clear: examPlayer.backInFrame },
  crowded: { warn: examPlayer.anotherPerson, clear: examPlayer.aloneInFrame },
};

/**
 * Person presence detection (SRS function 11): while the attempt is open and the device check passed a camera, tells
 * the student when they have left the camera frame ("Please return to the camera frame.", MSG16) or when another
 * person has appeared in it, again every so often while that lasts, and once when it is over. Spoken through
 * announce(), so a screen reader and the app's own read-aloud both say it, with the warning tone; the state drives the
 * on-screen notice.
 *
 * Neither is logged or flagged to the exam service: its activity log accepts only its own event codes and has none
 * for presence, and only staff can file an integrity report. When the face model or the camera cannot be opened, this
 * stays silent; the exam goes on.
 */
export function usePresenceMonitor({ deviceId, enabled, start = startPresenceWatch, tracker: trackerOptions }: {
  deviceId: string | null;
  enabled: boolean;
  start?: (options: PresenceWatchOptions) => Promise<PresenceWatch>;
  tracker?: PresenceTrackerOptions;
}): PresenceState {
  const [state, setState] = useState<PresenceState>(CLEAR);
  const active = enabled && deviceId !== null;

  useEffect(() => {
    if (!active || deviceId === null) {
      setState(CLEAR);
      return;
    }
    let stopped = false;
    let watch: PresenceWatch | null = null;
    const tracker = createPresenceTracker(trackerOptions);
    start({
      deviceId,
      onSample(persons, now) {
        if (stopped) return;
        const changes = tracker.sample(persons, now);
        if (changes.length === 0) return;
        setState({ away: tracker.away, crowded: tracker.crowded });
        for (const { condition, change } of changes) {
          if (change === "clear") {
            announce(SPEECH[condition].clear);
          } else {
            cues.play("warning");
            announce(SPEECH[condition].warn, { assertive: true });
          }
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
      setState(CLEAR);
    };
    // trackerOptions is left out on purpose: its timings are fixed for the life of the screen.
  }, [active, deviceId, start]);

  return state;
}
