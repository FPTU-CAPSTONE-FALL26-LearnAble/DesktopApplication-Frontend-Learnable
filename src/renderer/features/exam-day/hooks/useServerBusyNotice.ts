import { useCallback, useRef, useState } from "react";
import { announce } from "@/shared/a11y/announcer";
import { testDay } from "@/strings";

/** While the server stays busy, say so again this often, so the student knows the app is still working. */
const BUSY_REMINDER_MS = 8_000;

/** Tells the student, in text and speech, that a face sign-in request is waiting for a busy server. */
export function useServerBusyNotice() {
  const [serverBusy, setServerBusy] = useState(false);
  const announcedAt = useRef<number | null>(null);

  const clearBusy = useCallback(() => {
    announcedAt.current = null;
    setServerBusy(false);
  }, []);

  const showBusy = useCallback(() => {
    setServerBusy(true);
    const nowMs = performance.now();
    if (announcedAt.current !== null && nowMs - announcedAt.current < BUSY_REMINDER_MS) return;
    announcedAt.current = nowMs;
    announce(testDay.faceSignIn.busy);
  }, []);

  return { serverBusy, showBusy, clearBusy };
}
