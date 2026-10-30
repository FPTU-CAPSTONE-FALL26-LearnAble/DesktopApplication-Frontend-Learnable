import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EnrollmentStatus } from "@shared/domain/enrollment";
import {
  applyEvent,
  createEnrollmentEvents,
  createMockEnrollmentEvents,
  diffStatus,
  parseEventMessage,
  type EnrollmentEvent,
  type SocketConnector,
} from "./enrollmentEvents";

const base: EnrollmentStatus = {
  status: "notCheckedIn",
  examOpen: false,
  shiftEnded: false,
  serverTime: "2026-10-25T08:00:00.000Z",
};

/** Socket giả: test điều khiển open / message / close bằng tay. */
function fakeSocket() {
  let handlers: Parameters<SocketConnector["connect"]>[1] | null = null;
  const connector: SocketConnector & { connects: number; disconnects: number } = {
    connects: 0,
    disconnects: 0,
    connect(_id, h) {
      connector.connects += 1;
      handlers = h;
      return () => {
        connector.disconnects += 1;
        handlers = null;
      };
    },
  };
  return {
    connector,
    open: () => handlers?.onOpen(),
    send: (type: string) => handlers?.onMessage(JSON.stringify({ type })),
    close: () => {
      const h = handlers;
      handlers = null;
      h?.onClose();
    },
  };
}

function setup(initialServer: EnrollmentStatus = base) {
  const socket = fakeSocket();
  let server = initialServer;
  const fetchStatus = vi.fn(async () => server);
  const events: EnrollmentEvent["type"][] = [];
  const port = createEnrollmentEvents({
    socket: socket.connector,
    fetchStatus,
    pollIntervalMs: 10_000,
    retryMs: 2_000,
    maxRetryMs: 8_000,
  });
  const unsubscribe = port.subscribe("enr-1", base, (e) => events.push(e.type));
  return {
    socket,
    fetchStatus,
    events,
    unsubscribe,
    setServer: (next: Partial<EnrollmentStatus>) => {
      server = { ...server, ...next };
    },
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("diffStatus / applyEvent", () => {
  it("derives events from two snapshots, in order", () => {
    expect(
      diffStatus(base, { ...base, status: "checkedIn", examOpen: true }).map((e) => e.type),
    ).toEqual(["CHECKED_IN", "EXAM_OPENED"]);
    expect(diffStatus(base, base)).toEqual([]);
    expect(diffStatus(base, { ...base, status: "cancelled" }).map((e) => e.type)).toEqual([
      "CANCELLED",
    ]);
  });

  it("does not report check-in when the enrolment is cancelled", () => {
    expect(diffStatus(base, { ...base, status: "cancelled" }).map((e) => e.type)).not.toContain(
      "CHECKED_IN",
    );
  });

  it("applying an event that already happened changes nothing", () => {
    const open = applyEvent(base, { type: "EXAM_OPENED" });
    expect(diffStatus(open, applyEvent(open, { type: "EXAM_OPENED" }))).toEqual([]);
  });

  it("keeps a later status when CHECKED_IN arrives late", () => {
    const checked = { ...base, status: "devicesChecked" as const };
    expect(applyEvent(checked, { type: "CHECKED_IN" }).status).toBe("devicesChecked");
  });
});

describe("parseEventMessage", () => {
  it("reads known events and ignores everything else", () => {
    expect(parseEventMessage('{"type":"EXAM_OPENED","at":"x"}')).toEqual({ type: "EXAM_OPENED" });
    expect(parseEventMessage('{"type":"HELLO"}')).toBeNull();
    expect(parseEventMessage("not json")).toBeNull();
    expect(parseEventMessage(42)).toBeNull();
  });
});

describe("createEnrollmentEvents", () => {
  it("forwards socket events once, even if the server repeats them", async () => {
    const t = setup();
    t.socket.open();
    await vi.advanceTimersByTimeAsync(0);
    t.socket.send("CHECKED_IN");
    t.socket.send("CHECKED_IN");
    t.socket.send("EXAM_OPENED");
    expect(t.events).toEqual(["CHECKED_IN", "EXAM_OPENED"]);
  });

  it("catches up with a poll when the socket opens", async () => {
    const t = setup();
    t.setServer({ status: "checkedIn" }); // happened between the GET and the socket opening
    t.socket.open();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.events).toEqual(["CHECKED_IN"]);
    // The socket is up: no regular polling.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(t.fetchStatus).toHaveBeenCalledTimes(1);
  });

  it("falls back to polling when the socket drops, then reconnects", async () => {
    const t = setup();
    t.socket.open();
    await vi.advanceTimersByTimeAsync(0);
    const pollsAfterOpen = t.fetchStatus.mock.calls.length;

    t.setServer({ status: "checkedIn" }); // happens while the socket is dropping
    t.socket.close();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.events).toEqual(["CHECKED_IN"]); // immediate catch-up poll

    t.setServer({ examOpen: true });
    // Reconnect is due at 2 s, before the next poll at 10 s; let it fail again.
    await vi.advanceTimersByTimeAsync(2_000);
    expect(t.socket.connector.connects).toBe(2);
    t.socket.close();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.events).toEqual(["CHECKED_IN", "EXAM_OPENED"]);
    expect(t.fetchStatus.mock.calls.length).toBeGreaterThan(pollsAfterOpen + 1);

    // Socket comes back (retry doubled to 4 s): polling stops.
    await vi.advanceTimersByTimeAsync(4_000);
    t.socket.open();
    await vi.advanceTimersByTimeAsync(0);
    const pollsWhenBack = t.fetchStatus.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(t.fetchStatus.mock.calls.length).toBe(pollsWhenBack);
  });

  it("keeps polling through network errors", async () => {
    const t = setup();
    t.fetchStatus.mockRejectedValueOnce(new Error("offline"));
    t.socket.close(); // socket never came up
    await vi.advanceTimersByTimeAsync(0);
    expect(t.events).toEqual([]);
    t.setServer({ status: "checkedIn" });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.events).toEqual(["CHECKED_IN"]);
  });

  it("stops everything on unsubscribe", async () => {
    const t = setup();
    t.socket.close();
    await vi.advanceTimersByTimeAsync(0);
    t.unsubscribe();
    const calls = t.fetchStatus.mock.calls.length;
    const connects = t.socket.connector.connects;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(t.fetchStatus.mock.calls.length).toBe(calls);
    expect(t.socket.connector.connects).toBe(connects);
  });
});

describe("createMockEnrollmentEvents", () => {
  it("emits to subscribers until they unsubscribe", () => {
    const mock = createMockEnrollmentEvents();
    const seen: string[] = [];
    const off = mock.subscribe("enr-1", base, (e) => seen.push(e.type));
    mock.emit({ type: "EXAM_OPENED" });
    off();
    mock.emit({ type: "SHIFT_ENDED" });
    expect(seen).toEqual(["EXAM_OPENED"]);
    expect(mock.subscriberCount()).toBe(0);
  });
});
