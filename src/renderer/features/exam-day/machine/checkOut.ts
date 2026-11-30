import type { Event, MachineState, TestDayPorts } from "./types";
import { waitingForCheckOut } from "./testDayMachine";

const POLL_MS = 5000;

export interface CheckOutWatcher {
  /**
   * Read the entry status every 5 s while the student waits for the lecturer to check them out after submitting.
   * Stops by itself once they are checked out or the flow moves on (sign-out); the returned function stops it too.
   */
  watch(): () => void;
  /** One read now: the student asks to check again. */
  checkNow(): Promise<void>;
}

/**
 * Check-out after submission. The exam service lets only the lecturer check a student out, and only once the attempt
 * is submitted; the desktop learns of it from the student's own entry status. Kept apart from the admission
 * controller, whose polling ends when the exam starts.
 */
export function createCheckOutWatcher(opts: {
  ports: Pick<TestDayPorts, "api">;
  dispatch: (event: Event) => void;
  getState: () => MachineState;
  pollMs?: number;
}): CheckOutWatcher {
  const { ports, dispatch, getState, pollMs = POLL_MS } = opts;

  /** One read for the selected schedule; true while the student is still waiting afterwards. */
  async function read(signal: AbortSignal): Promise<boolean> {
    const id = getState().context.enrollment?.scheduleId;
    const current = () => !signal.aborted && waitingForCheckOut(getState()) && getState().context.enrollment?.scheduleId === id;
    if (!id || !ports.api.getScheduleStatus || !current()) return false;
    try {
      const status = await ports.api.getScheduleStatus(id, undefined, signal);
      if (!current()) return false;
      dispatch({ type: "CHECK_OUT_STATUS_LOADED", status });
    } catch { /* Offline or refused: the next read tries again. */ }
    return current();
  }

  return {
    watch() {
      const abort = new AbortController();
      let timer: ReturnType<typeof setTimeout> | null = null;
      const tick = async () => {
        timer = null;
        if (await read(abort.signal)) timer = setTimeout(() => void tick(), pollMs);
      };
      void tick();
      return () => { abort.abort(); if (timer !== null) clearTimeout(timer); };
    },
    async checkNow() { await read(new AbortController().signal); },
  };
}
