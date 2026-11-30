import { expect, it } from "vitest";
import type { EntryStatus } from "@shared/domain/entry-status";
import { entryMessage } from "./entryMessage";

const status = (overrides: Partial<EntryStatus>): EntryStatus => ({
  examScheduleId: "s", enrollmentId: "e", state: "Unavailable", canEnterWaitingRoom: false, canStartExam: false,
  scheduleStatus: "Open", attendanceStatus: "Present", openedAt: null, attemptId: null,
  serverTime: "2026-11-30T00:45:00Z", messageCode: "EXAM_UNAVAILABLE", announcementText: "Ca thi hiện không khả dụng.", ...overrides,
});

it("shows English copy for the exam service's codes, never its Vietnamese announcement", () => {
  expect(entryMessage(status({ messageCode: "EXAM_CHECK_IN_REQUIRED" }))).toBe("You are not checked in yet. Please wait for the lecturer to check you in.");
  expect(entryMessage(status({ messageCode: "EXAM_SEAT_UNAVAILABLE" }))).toMatch(/^Your seat is not available/);
  expect(entryMessage(status({}))).not.toMatch(/khả dụng/);
});

it("tells too early from too late for a closed entry window", () => {
  // 08:00 in Vietnam is 01:00Z; the server says 00:45Z.
  expect(entryMessage(status({ messageCode: "EXAM_ENTRY_CLOSED" }), "2026-11-30T01:00:00Z")).toBe(
    "The exam is open, but you can start only from 08:00. The app moves you on by itself.");
  expect(entryMessage(status({ messageCode: "EXAM_ENTRY_CLOSED" }), "2026-11-30T00:00:00Z")).toMatch(/has ended/);
  expect(entryMessage(status({ messageCode: "EXAM_ENTRY_CLOSED" }))).toMatch(/has ended/);
});

it("leaves an unknown code to the screen's own wording", () => {
  expect(entryMessage(status({ messageCode: "EXAM_IDENTITY_PENDING" }))).toBeNull();
  expect(entryMessage(null)).toBeNull();
});
