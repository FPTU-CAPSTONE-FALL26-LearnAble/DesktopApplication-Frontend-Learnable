import { useEffect, useRef, useState } from "react";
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

/**
 * What the student hears for each change. Starting and reminding are assertive, with the warning tone.
 * Read on each change rather than once at load, so it is in the interface language the student chose.
 */
const SPEECH: Record<PresenceChange["condition"], { readonly warn: string; readonly clear: string }> = {
  away: { get warn() { return examPlayer.outOfFrame; }, get clear() { return examPlayer.backInFrame; } },
  crowded: { get warn() { return examPlayer.anotherPerson; }, get clear() { return examPlayer.aloneInFrame; } },
};

/**
 * Person presence detection (SRS function 11): while the attempt is open and the device check passed a camera, tells
 * the student when they have left the camera frame ("Please return to the camera frame.", MSG16) or when another
 * person has appeared in it, again every so often while that lasts, and once when it is over. Spoken through
 * announce(), so a screen reader and the app's own read-aloud both say it, with the warning tone; the state drives the
 * on-screen notice.
 *
 * `onChange` hears every change so the session can log it (PERSON_NOT_DETECTED, MULTIPLE_PERSONS_DETECTED, …); this
 * hook knows nothing of the activity log. When the face model or the camera cannot be opened, this stays silent; the
 * exam goes on.
 */
export function usePresenceMonitor({ deviceId, enabled, start = startPresenceWatch, tracker: trackerOptions, onChange }: {
  deviceId: string | null;
  enabled: boolean;
  /** Hears each change as it is said (start, remind, clear), e.g. to log it. */
  onChange?: (change: PresenceChange) => void;
  start?: (options: PresenceWatchOptions) => Promise<PresenceWatch>;
  tracker?: PresenceTrackerOptions;
}): PresenceState {
  const [state, setState] = useState<PresenceState>(CLEAR);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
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
          onChangeRef.current?.({ condition, change });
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
