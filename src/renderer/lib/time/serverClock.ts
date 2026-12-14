/**
 * Đồng hồ theo giờ máy chủ (SRS §5.2: đồng hồ client và server phải đồng bộ cho
 * timer thi). Mỗi lần nhận `serverTime`, ước lượng độ lệch theo điểm giữa của
 * request để trừ nửa round-trip; đếm ngược TD-05 và mốc hết ca đều dùng `now()`.
 */
export interface ServerClock {
  /** Thời điểm hiện tại theo giờ máy chủ (ms epoch). */
  now(): number;
  /** serverTime − localTime, ms. */
  offsetMs(): number;
  /** Cập nhật độ lệch từ một response; `sentAt`/`receivedAt` là giờ máy local. */
  sync(serverTimeIso: string, sentAt: number, receivedAt: number): void;
}

export function createServerClock(localNow: () => number = Date.now, elapsedNow?: () => number): ServerClock {
  let offset = 0;
  let anchor: { epoch: number; elapsed: number } | null = null;
  return {
    now: () => anchor && elapsedNow ? anchor.epoch + elapsedNow() - anchor.elapsed : localNow() + offset,
    offsetMs: () => offset,
    sync(serverTimeIso, sentAt, receivedAt) {
      const serverTime = Date.parse(serverTimeIso);
      if (Number.isNaN(serverTime)) return;
      offset = serverTime - (sentAt + receivedAt) / 2;
      if (elapsedNow) anchor = { epoch: serverTime + Math.max(0, receivedAt - sentAt) / 2, elapsed: elapsedNow() };
    },
  };
}

/** Đồng hồ dùng chung của app. */
export const serverClock = createServerClock(Date.now, () => performance.now());
