import "fake-indexeddb/auto";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ActivityEvent, ActivitySignal } from "@shared/domain/activity";
import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import type { DeviceResult } from "@shared/domain/devices";
import type { PresenceWatchOptions } from "@/lib/vision/presenceWatch";
import { ExamRoute } from "./ExamRoute";

// The camera's person counts come from the test, not MediaPipe.
const presence = vi.hoisted(() => ({ options: null as PresenceWatchOptions | null }));
vi.mock("@/lib/vision/presenceWatch", () => ({
  startPresenceWatch: async (options: PresenceWatchOptions) => { presence.options = options; return { stop: () => {} }; },
}));

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string }[] };
const created = __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === "clear-created")!;
const envelope = (data: unknown) => new Response(JSON.stringify({ success: true, message: "ok", data, errors: null }));
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); delete (window as { learnable?: unknown }).learnable; });

function serveActivity(data: { attemptId: string }) {
  const uploaded: ActivityEvent[] = [];
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (url, init) => {
    const path = String(url);
    if (path.endsWith("/activity-policy")) return envelope({ enabled: true, policyVersion: "v1", retentionDays: 30, consentAccepted: true,
      uploadGraceSeconds: 600, maxBatchSize: 100, maxMetadataBytes: 2048, flushIntervalSeconds: 1, flushJitterSeconds: 0, eventTypes: [] });
    if (path.endsWith("/activity-sessions")) {
      const body = JSON.parse(String(init?.body)) as { clientSessionId: string; clientStartedAt: string };
      return envelope({ sessionId: "11111111-1111-4111-8111-111111111111", attemptId: data.attemptId, clientSessionId: body.clientSessionId,
        schemaVersion: 1, serverTime: body.clientStartedAt, clientStartedAt: body.clientStartedAt, timelineAnchorAt: body.clientStartedAt,
        timeBasis: "ServerAnchored", expiresAt: "2099-01-01T00:00:00Z", uploadDeadlineAt: "2099-01-01T00:00:00Z" });
    }
    if (path.endsWith("/activities/batch")) {
      const { events } = JSON.parse(String(init?.body)) as { events: ActivityEvent[] };
      uploaded.push(...events);
      return envelope({ acceptedEventIds: events.map(e => e.clientEventId), duplicateEventIds: [], serverTime: new Date().toISOString() });
    }
    return new Response(created.response);
  }));
  return uploaded;
}

it("logs each presence episode once when it starts and once when it ends, without the reminders", async () => {
  const data = JSON.parse(created.response).data;
  const uploaded = serveActivity(data);
  (window as { learnable?: unknown }).learnable = { lockdown: { onActivity: () => () => {} } };
  const devices: DeviceResult = { cameraOk: true, gestureAvailable: false, gestures: DEFAULT_GESTURE_SETTINGS, audioOk: true,
    cameraDeviceId: "cam-1", audioOutputDeviceId: null };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:attemptId" element={<ExamRoute candidateId="presence-ui" deviceResult={devices} />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    await screen.findByText("Answers saved");
    await waitFor(() => expect(presence.options?.deviceId).toBe("cam-1"));
    // Empty for 40 s (out of frame, then a reminder at 35 s), then two people for 4 s, then the student alone.
    const counts = [...Array<number>(41).fill(0), 2, 2, 2, 2, 1, 1];
    act(() => counts.forEach((count, i) => presence.options!.onSample(count, i * 1_000)));
    await waitFor(() => expect(uploaded.map(e => e.eventType).filter(type => type !== "APP_SESSION_STARTED")).toEqual([
      "PERSON_NOT_DETECTED", "PERSON_DETECTED", "MULTIPLE_PERSONS_DETECTED", "MULTIPLE_PERSONS_CLEARED",
    ]), { timeout: 4000 });
    expect(uploaded.filter(e => e.eventType.includes("PERSON")).map(e => e.metadata)).toEqual([{}, {}, {}, {}]);
  } finally { client.clear(); }
});

it("logs the session, opened questions and main's observations for an accepted policy", async () => {
  const data = JSON.parse(created.response).data;
  const uploaded: ActivityEvent[] = [];
  let sessionBody: unknown;
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (url, init) => {
    const path = String(url);
    if (path.endsWith("/activity-policy")) return envelope({ enabled: true, policyVersion: "v1", retentionDays: 30, consentAccepted: true,
      uploadGraceSeconds: 600, maxBatchSize: 100, maxMetadataBytes: 2048, flushIntervalSeconds: 1, flushJitterSeconds: 0, eventTypes: [] });
    if (path.endsWith("/activity-sessions")) {
      sessionBody = JSON.parse(String(init?.body));
      const body = sessionBody as { clientSessionId: string; clientStartedAt: string };
      return envelope({ sessionId: "11111111-1111-4111-8111-111111111111", attemptId: data.attemptId, clientSessionId: body.clientSessionId,
        schemaVersion: 1, serverTime: body.clientStartedAt, clientStartedAt: body.clientStartedAt, timelineAnchorAt: body.clientStartedAt,
        timeBasis: "ServerAnchored", expiresAt: "2099-01-01T00:00:00Z", uploadDeadlineAt: "2099-01-01T00:00:00Z" });
    }
    if (path.endsWith("/activities/batch")) {
      const { events } = JSON.parse(String(init?.body)) as { events: ActivityEvent[] };
      uploaded.push(...events);
      return envelope({ acceptedEventIds: events.map(e => e.clientEventId), duplicateEventIds: [], serverTime: new Date().toISOString() });
    }
    return new Response(created.response);
  }));
  let fromMain: ((signal: ActivitySignal) => void) | undefined;
  (window as { learnable?: unknown }).learnable = { lockdown: { onActivity: (listener: (signal: ActivitySignal) => void) => { fromMain = listener; return () => {}; } } };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:attemptId" element={<ExamRoute candidateId="activity-ui" />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    await screen.findByText("Answers saved");
    await userEvent.setup().click(screen.getByRole("button", { name: "Next" }));
    fromMain?.({ type: "EXAM_WINDOW_FOCUS_LOST", metadata: {} });
    await waitFor(() => expect(uploaded.map(e => e.eventType)).toEqual(["APP_SESSION_STARTED", "QUESTION_OPENED", "EXAM_WINDOW_FOCUS_LOST"]), { timeout: 4000 });
    expect(sessionBody).toMatchObject({ schemaVersion: 1 });
    expect(uploaded.map(e => e.sequenceNumber)).toEqual([1, 2, 3]);
    expect(uploaded[1]!.metadata).toEqual({ attemptQuestionId: data.questions[0].attemptQuestionId });
  } finally { client.clear(); }
});
