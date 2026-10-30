import { useEffect, useState } from "react";
import { serverClock } from "@/lib/time/serverClock";

/** Giờ server (ms), cập nhật mỗi `intervalMs` — cho đồng hồ đếm ngược TD-05. */
export function useServerNow(intervalMs = 1_000, clock: { now(): number } = serverClock): number {
  const [now, setNow] = useState(() => clock.now());
  useEffect(() => {
    const id = setInterval(() => setNow(clock.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs, clock]);
  return now;
}
