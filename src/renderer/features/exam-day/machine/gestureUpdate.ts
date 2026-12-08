import { gestureUpdateNeeded } from "../gestureSetup";
import type { Event, MachineState, TestDayPorts } from "./types";

/** A failed download is tried again this long after it failed, until it succeeds or the student signs out. */
export const GESTURE_RETRY_MS = 5000;

/**
 * UC-68 / BR-26: before anything else after sign-in, this computer must hold the university's current hand gesture
 * settings. Equal versions go straight on. Otherwise the new version is downloaded and installed on the update screen;
 * a failed download (or a version that could not be read) blocks the student there and is retried by itself, because
 * nobody may start an exam with the old settings.
 */
export function createGestureUpdate(opts: {
  gestures: NonNullable<TestDayPorts["gestures"]>;
  send: (event: Event) => void;
  getState: () => MachineState;
  /** Continues the sign-in flow once the settings are current (reads today's exams). */
  proceed: () => Promise<void>;
}) {
  const { gestures, send, getState, proceed } = opts;
  let token = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const cancel = () => {
    token++;
    if (retryTimer !== null) clearTimeout(retryTimer);
    retryTimer = null;
  };
  const downloading = () => getState().step === "gestureUpdate" && getState().context.gestureUpdatePhase === "downloading";

  /** Installs what was read, or marks the download failed and tries again later. */
  function settle(mine: number, latest: Awaited<ReturnType<typeof gestures.latest>>): Promise<void> {
    if (mine !== token || !downloading()) return Promise.resolve();
    if (latest && !gestureUpdateNeeded(latest, gestures.installed())) {
      send({ type: "GESTURE_UPDATE_NOT_NEEDED" });
      return proceed();
    }
    try {
      if (!latest) throw new Error("Gesture settings could not be read");
      gestures.install(latest);
      send({ type: "GESTURE_UPDATE_DOWNLOADED", configuration: latest });
    } catch {
      send({ type: "GESTURE_UPDATE_FAILED" });
      retryTimer = setTimeout(() => { retryTimer = null; void retry(); }, GESTURE_RETRY_MS);
    }
    return Promise.resolve();
  }

  async function retry(): Promise<void> {
    const { step, context } = getState();
    if (step !== "gestureUpdate" || context.gestureUpdatePhase !== "failed") return;
    if (retryTimer !== null) clearTimeout(retryTimer);
    retryTimer = null;
    const mine = ++token;
    send({ type: "GESTURE_UPDATE_DOWNLOADING" });
    await settle(mine, await gestures.latest());
  }

  return {
    /** Straight after sign-in: goes on when this computer is current, otherwise opens the update screen. */
    async check(): Promise<void> {
      const mine = ++token;
      const latest = await gestures.latest();
      if (mine !== token || getState().step !== "loading") return;
      if (latest && !gestureUpdateNeeded(latest, gestures.installed())) return proceed();
      send({ type: "GESTURE_UPDATE_REQUIRED", configuration: latest });
      // A version that could not be read cannot be compared: the student waits on the update screen while it retries.
      if (latest) await settle(mine, latest);
      else retryTimer = setTimeout(() => { retryTimer = null; void retry(); }, GESTURE_RETRY_MS);
    },
    retry,
    /** The student continues from the update screen once the new settings are installed. */
    async done(): Promise<void> {
      if (getState().step !== "gestureUpdate" || getState().context.gestureUpdatePhase !== "installed") return;
      send({ type: "GESTURE_UPDATE_INSTALLED" });
      await proceed();
    },
    cancel,
  };
}
