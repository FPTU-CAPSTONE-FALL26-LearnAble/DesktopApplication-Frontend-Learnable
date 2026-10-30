import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import type { ExamSession } from "@shared/domain/exam";
import type { DeviceResult } from "@shared/domain/devices";
import { ExamEntryRoute } from "./ExamEntryRoute";

const state = vi.hoisted(() => ({
  handoff: { session: null as ExamSession | null, deviceResult: null as DeviceResult | null },
  exam: vi.fn((_props: unknown) => null),
}));
vi.mock("@/features/exam-day", () => ({ useExamHandoff: () => state.handoff }));
vi.mock("@/features/exam-taking", () => ({ ExamRoute: (props: unknown) => state.exam(props) }));
afterEach(() => { cleanup(); state.exam.mockClear(); });

describe("ExamEntryRoute", () => {
  const session: ExamSession = { sessionId: "current", examName: "Exam", durationMinutes: 90, endsAt: "end" };
  const deviceResult: DeviceResult = { cameraOk: true, audioOk: true, gestureAvailable: true, cameraDeviceId: "selected", audioOutputDeviceId: "speaker" };
  function renderAt(id: string) {
    render(<MemoryRouter initialEntries={[`/thi/${id}`]}><Routes><Route path="/thi/:sessionId" element={<ExamEntryRoute />} /></Routes></MemoryRouter>);
  }
  it("hands matching session and selected devices to the exam", () => {
    state.handoff = { session, deviceResult };
    renderAt("current");
    expect(state.exam).toHaveBeenCalledWith({ knownSession: session, deviceResult });
  });
  it("discards both stale session and devices for a different URL", () => {
    state.handoff = { session, deviceResult };
    renderAt("other");
    expect(state.exam).toHaveBeenCalledWith({ knownSession: undefined, deviceResult: null });
  });
  it("allows the exam to fetch by id after crash/resume", () => {
    state.handoff = { session: null, deviceResult: null };
    renderAt("current");
    expect(state.exam).toHaveBeenCalledWith({ knownSession: undefined, deviceResult: null });
  });
});
