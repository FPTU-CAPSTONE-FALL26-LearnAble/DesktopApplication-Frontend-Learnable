import type { EnrollmentStatus } from "@shared/domain/enrollment";

/**
 * Sự kiện ngày thi đẩy tới máy sinh viên (TD-03 điểm danh, TD-05 mở đề…).
 *
 * Một "port" duy nhất cho máy trạng thái test-day; bên trong là WebSocket, rơi
 * về polling khi socket đứt, và tự nối lại. Mọi sự kiện được áp lên một bản chụp
 * trạng thái: sự kiện nào không đổi bản chụp thì bỏ — nhờ vậy khi chuyển qua lại
 * giữa socket và polling, máy trạng thái không nhận cùng một sự kiện hai lần.
 */
export type EnrollmentEvent =
  | { type: "CHECKED_IN" }
  | { type: "EXAM_OPENED" }
  | { type: "SHIFT_ENDED" }
  | { type: "CANCELLED" };

export type EnrollmentEventType = EnrollmentEvent["type"];

export interface EnrollmentEvents {
  /**
   * Nghe sự kiện của một ca thi. `initial` là trạng thái controller vừa GET —
   * mốc để so khi poll. Trả về hàm hủy.
   */
  subscribe(
    enrollmentId: string,
    initial: EnrollmentStatus,
    onEvent: (event: EnrollmentEvent) => void,
  ): () => void;
}

const AFTER_CHECK_IN = new Set<EnrollmentStatus["status"]>([
  "checkedIn",
  "devicesChecked",
  "inProgress",
  "submitted",
  "checkedOut",
]);

/** Sự kiện suy ra từ hai bản chụp liên tiếp (dùng cho polling). */
export function diffStatus(prev: EnrollmentStatus, next: EnrollmentStatus): EnrollmentEvent[] {
  const events: EnrollmentEvent[] = [];
  if (prev.status === "notCheckedIn" && AFTER_CHECK_IN.has(next.status)) {
    events.push({ type: "CHECKED_IN" });
  }
  if (!prev.examOpen && next.examOpen) events.push({ type: "EXAM_OPENED" });
  if (!prev.shiftEnded && next.shiftEnded) events.push({ type: "SHIFT_ENDED" });
  if (prev.status !== "cancelled" && next.status === "cancelled") {
    events.push({ type: "CANCELLED" });
  }
  return events;
}

/** Áp một sự kiện lên bản chụp (dùng cho socket). */
export function applyEvent(snapshot: EnrollmentStatus, event: EnrollmentEvent): EnrollmentStatus {
  switch (event.type) {
    case "CHECKED_IN":
      return snapshot.status === "notCheckedIn" ? { ...snapshot, status: "checkedIn" } : snapshot;
    case "EXAM_OPENED":
      return { ...snapshot, examOpen: true };
    case "SHIFT_ENDED":
      return { ...snapshot, shiftEnded: true };
    case "CANCELLED":
      return { ...snapshot, status: "cancelled" };
  }
}

const EVENT_TYPES = new Set<string>(["CHECKED_IN", "EXAM_OPENED", "SHIFT_ENDED", "CANCELLED"]);

/** Đọc một message socket `{ "type": "CHECKED_IN", ... }`; message lạ → null. */
export function parseEventMessage(data: unknown): EnrollmentEvent | null {
  if (typeof data !== "string") return null;
  try {
    const parsed: unknown = JSON.parse(data);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "type" in parsed &&
      typeof parsed.type === "string" &&
      EVENT_TYPES.has(parsed.type)
    ) {
      return { type: parsed.type as EnrollmentEventType };
    }
  } catch {
    // bỏ qua message không phải JSON
  }
  return null;
}

/** Kết nối socket tối thiểu mà port cần — tách ra để test không cần WebSocket thật. */
export interface SocketConnector {
  connect(
    enrollmentId: string,
    handlers: {
      onOpen: () => void;
      onMessage: (data: unknown) => void;
      /** Đóng hoặc lỗi — port chuyển sang polling và hẹn nối lại. */
      onClose: () => void;
    },
  ): () => void;
}

export interface EnrollmentEventsOptions {
  socket: SocketConnector;
  fetchStatus: (enrollmentId: string) => Promise<EnrollmentStatus>;
  /** Chu kỳ poll khi socket đứt (plan §3: 10 s). */
  pollIntervalMs?: number;
  /** Lần nối lại đầu; nhân đôi mỗi lần thất bại, tối đa `maxRetryMs`. */
  retryMs?: number;
  maxRetryMs?: number;
}

export function createEnrollmentEvents({
  socket,
  fetchStatus,
  pollIntervalMs = 10_000,
  retryMs = 2_000,
  maxRetryMs = 30_000,
}: EnrollmentEventsOptions): EnrollmentEvents {
  return {
    subscribe(enrollmentId, initial, onEvent) {
      let snapshot = initial;
      let stopped = false;
      let disconnect: (() => void) | null = null;
      let pollTimer: ReturnType<typeof setTimeout> | null = null;
      let retryTimer: ReturnType<typeof setTimeout> | null = null;
      let nextRetry = retryMs;

      const emitFrom = (next: EnrollmentStatus) => {
        const events = diffStatus(snapshot, next);
        snapshot = next;
        for (const event of events) onEvent(event);
      };

      const stopPolling = () => {
        if (pollTimer !== null) clearTimeout(pollTimer);
        pollTimer = null;
      };

      const poll = async () => {
        pollTimer = null;
        try {
          const next = await fetchStatus(enrollmentId);
          if (!stopped) emitFrom(next);
        } catch {
          // mạng lỗi: giữ bản chụp, thử lại ở chu kỳ sau
        }
        if (!stopped && pollTimer === null && disconnect === null) {
          pollTimer = setTimeout(() => void poll(), pollIntervalMs);
        }
      };

      const connect = () => {
        retryTimer = null;
        if (stopped) return;
        disconnect = socket.connect(enrollmentId, {
          onOpen: () => {
            nextRetry = retryMs;
            stopPolling();
            // Bắt kịp khoảng hở trước khi socket mở (sau GET ban đầu hoặc sau lần
            // poll cuối). poll() không tự hẹn tiếp vì socket đang nối.
            void poll();
          },
          onMessage: (data) => {
            const event = parseEventMessage(data);
            if (event) emitFrom(applyEvent(snapshot, event));
          },
          onClose: () => {
            disconnect = null;
            if (stopped) return;
            // Bắt kịp ngay những gì lỡ, rồi poll đều cho tới khi socket nối lại.
            if (pollTimer === null) void poll();
            retryTimer = setTimeout(connect, nextRetry);
            nextRetry = Math.min(nextRetry * 2, maxRetryMs);
          },
        });
      };

      connect();

      return () => {
        stopped = true;
        stopPolling();
        if (retryTimer !== null) clearTimeout(retryTimer);
        disconnect?.();
        disconnect = null;
      };
    },
  };
}

/** Port giả cho test và demo: `emit()` bắn sự kiện tới mọi subscriber. */
export function createMockEnrollmentEvents(): EnrollmentEvents & {
  emit(event: EnrollmentEvent): void;
  subscriberCount(): number;
} {
  const listeners = new Set<(event: EnrollmentEvent) => void>();
  return {
    subscribe(_enrollmentId, _initial, onEvent) {
      listeners.add(onEvent);
      return () => listeners.delete(onEvent);
    },
    emit(event) {
      for (const listener of listeners) listener(event);
    },
    subscriberCount: () => listeners.size,
  };
}
