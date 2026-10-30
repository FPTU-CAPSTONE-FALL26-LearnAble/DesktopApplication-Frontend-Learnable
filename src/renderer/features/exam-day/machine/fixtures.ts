import type { Enrollment, EnrollmentStatus } from "@shared/domain/enrollment";
import type { DeviceResult } from "./types";

/** Dữ liệu mẫu cho test máy trạng thái / controller / guard. */
export const NOW = Date.parse("2026-10-25T08:00:00.000Z");
const MIN = 60_000;

export function enrollment(id: string, over: Partial<Enrollment> = {}): Enrollment {
  return {
    enrollmentId: id,
    examName: "Final exam",
    subjectCode: "PRO192",
    subjectName: "Object-Oriented Programming",
    shiftStart: new Date(NOW + 10 * MIN).toISOString(),
    shiftEnd: new Date(NOW + 100 * MIN).toISOString(),
    checkInOpensAt: new Date(NOW - 20 * MIN).toISOString(),
    room: "BE-301",
    seat: "14",
    durationMinutes: 90,
    status: "notCheckedIn",
    ...over,
  };
}

/** Ca buổi chiều — chưa tới cửa sổ điểm danh. */
export const later = enrollment("enr-later", {
  checkInOpensAt: new Date(NOW + 4 * 60 * MIN).toISOString(),
  shiftStart: new Date(NOW + 5 * 60 * MIN).toISOString(),
  shiftEnd: new Date(NOW + 6 * 60 * MIN).toISOString(),
});

export function status(over: Partial<EnrollmentStatus> = {}): EnrollmentStatus {
  return {
    status: "notCheckedIn",
    examOpen: false,
    shiftEnded: false,
    serverTime: new Date(NOW).toISOString(),
    ...over,
  };
}

export const devicesOk: DeviceResult = {
  cameraOk: true,
  gestureAvailable: true,
  audioOk: true,
  cameraDeviceId: "cam-1",
  audioOutputDeviceId: "out-1",
};

export const session = {
  sessionId: "sess-1",
  examName: "PRO192 — Final exam",
  durationMinutes: 90,
  endsAt: new Date(NOW + 100 * MIN).toISOString(),
};
