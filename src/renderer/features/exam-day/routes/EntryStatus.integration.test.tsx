import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { entryStatusSchema } from "@shared/contracts/entry-status";
import { testDayStore } from "../store/testDayStore";
import { initialContext } from "../machine/types";
import { reduce } from "../machine/testDayMachine";
import { EndedRoute } from "./EndedRoute";
import { WaitCheckInRoute } from "./WaitCheckInRoute";
import { StartExamRoute } from "./StartExamRoute";
import { expectedPath } from "../guard";

vi.mock("../runtime", () => ({ testDayController: { retryLoad: vi.fn() }, signOutAll: vi.fn() }));
declare const __ENTRY_PROVIDER_CASES__: { cases: { name: string; status: number; response: string }[] };
afterEach(cleanup);

it.each([
  ["not-checked-in", "/cho-diem-danh"], ["waiting-for-open", "/bat-dau-thi"],
  ["submitted", "/ca-thi-ket-thuc"], ["checked-out", "/ca-thi-ket-thuc"],
  ["cancelled", "/ca-thi-ket-thuc"], ["closed", "/ca-thi-ket-thuc"],
])("shows and announces the provider decision for %s at its guarded screen", (name, path) => {
  const wire = __ENTRY_PROVIDER_CASES__.cases.find(c => c.name === name)!;
  const status = entryStatusSchema.parse(JSON.parse(wire.response).data);
  const state = reduce({ step: "loading", context: { ...initialContext,
    enrollment: { scheduleId: status.examScheduleId, enrollmentId: null, examName: "Exam", subjectCode: "Unknown", subjectName: "Unknown", room: "Room", seat: "Unknown", durationMinutes: null, status: null, scheduleStatus: "Open", shiftStart: status.serverTime, shiftEnd: status.serverTime, checkInOpensAt: status.serverTime },
    deviceResult: { cameraOk: true, audioOk: true, gestureAvailable: true, cameraDeviceId: null, audioOutputDeviceId: null },
  } }, { type: "ENTRY_STATUS_LOADED", status });
  testDayStore.setState({ state });
  expect(expectedPath(state)).toBe(path);
  render(<MemoryRouter>{state.step === "ended" ? <EndedRoute /> : state.step === "waitCheckIn" ? <WaitCheckInRoute /> : <StartExamRoute />}</MemoryRouter>);
  expect(screen.getAllByText(status.announcementText).some(element => !element.hidden)).toBe(true);
  expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleDescription(expect.stringContaining(status.announcementText));
});
