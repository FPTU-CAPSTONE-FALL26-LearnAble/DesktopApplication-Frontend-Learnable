import { useEffect, useRef, useState } from "react";
import { announce } from "@/shared/a11y/announcer";
import { cues } from "@/lib/audio/cues";
import { strings } from "@/strings";
import { serverClock } from "@/lib/time/serverClock";

/** Mốc phút còn lại được đọc to — sinh viên khiếm thị không nhìn thấy đồng hồ. */
const ANNOUNCE_AT_MINUTES = [30, 15, 5, 1];

/**
 * FR-03: đếm ngược tới endsAt của server (không tự đếm phút trên client),
 * announce ở các mốc, gọi onExpire đúng một lần khi hết giờ.
 */
export function useExamTimer(endsAt: string, onExpire: () => void) {
  const [remainingMs, setRemainingMs] = useState(() => new Date(endsAt).getTime() - serverClock.now());
  const announcedRef = useRef(new Set<number>());
  const expiredRef = useRef(false);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  useEffect(() => {
    if (new Date(endsAt).getTime() > serverClock.now()) expiredRef.current = false;
    const tick = (): void => {
      const ms = new Date(endsAt).getTime() - serverClock.now();
      setRemainingMs(ms);

      const minutes = Math.ceil(ms / 60_000);
      if (ANNOUNCE_AT_MINUTES.includes(minutes) && !announcedRef.current.has(minutes)) {
        announcedRef.current.add(minutes);
        announce(strings.announce.timeRemaining(minutes), { assertive: minutes <= 5 });
        cues.play("warning");
      }

      if (ms <= 0 && !expiredRef.current) {
        expiredRef.current = true;
        onExpireRef.current();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [endsAt]);

  return { remainingMs: Math.max(0, remainingMs) };
}
