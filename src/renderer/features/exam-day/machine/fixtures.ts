import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import type { ExamSchedule } from "@shared/domain/enrollment";
import type { EntryStatus } from "@shared/domain/entry-status";
import type { DeviceResult } from "./types";

/** Dữ liệu mẫu cho test máy trạng thái / controller / guard. */
export const NOW = Date.parse("2026-10-25T08:00:00.000Z");
const MIN = 60_000;

export function schedule(id: string, over: Partial<ExamSchedule> = {}): ExamSchedule {
  return {
    scheduleId: id,
    examName: "Final exam",
    subjectCode: "PRO192",
    subjectName: "Object-Oriented Programming",
    shiftStart: new Date(NOW + 10 * MIN).toISOString(),
    shiftEnd: new Date(NOW + 100 * MIN).toISOString(),
    checkInOpensAt: new Date(NOW - 20 * MIN).toISOString(),
    room: "BE-301",
    seat: "14",
    durationMinutes: 90,
    scheduleStatus: "Published",
    ...over,
  };
}

/** Ca buổi chiều — chưa tới cửa sổ điểm danh. */
export const later = schedule("sch-later", {
  checkInOpensAt: new Date(NOW + 4 * 60 * MIN).toISOString(),
  shiftStart: new Date(NOW + 5 * 60 * MIN).toISOString(),
  shiftEnd: new Date(NOW + 6 * 60 * MIN).toISOString(),
});

export function entry(scheduleId: string, over: Partial<EntryStatus> = {}): EntryStatus {
  return {
    examScheduleId: scheduleId, enrollmentId: "enr-1", state: "NotCheckedIn",
    canEnterWaitingRoom: false, canStartExam: false, scheduleStatus: "Published", attendanceStatus: "NotCheckedIn",
    openedAt: null, attemptId: null, serverTime: new Date(NOW).toISOString(),
    messageCode: "EXAM_CHECK_IN_REQUIRED", announcementText: "Please wait for check-in.",
    ...over,
  };
}

export const devicesOk: DeviceResult = {
  cameraOk: true,
  gestureAvailable: true,
  audioOk: true,
  cameraDeviceId: "cam-1",
  audioOutputDeviceId: "out-1",
  gestures: DEFAULT_GESTURE_SETTINGS,
};

export const attempt = {
  attemptId: "sess-1",
  examName: "PRO192 — Final exam",
  durationMinutes: 90,
  endsAt: new Date(NOW + 100 * MIN).toISOString(),
};
