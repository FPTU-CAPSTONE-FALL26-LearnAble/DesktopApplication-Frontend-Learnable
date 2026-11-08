/**
 * Discovery consumes the verified backend schedule contract.
 * Entry status uses the authoritative schedule read. Legacy enrollment operations
 * below remain for legacy callers; the supported simulator and schedule entry never call them.
 * GET  /exam-enrollments/:id                trạng thái (khi mở app, khi poll)
 * POST /exam-enrollments/:id/device-check   TD-04 — kết quả kiểm thiết bị
 * POST /exam-enrollments/:id/start          TD-05 — bắt đầu, trả về phiên thi;
 *                                           409 nếu đề chưa mở / đã hết ca
 * Production entry polls /me/exam-schedules/:id/entry-status without a WebSocket.
 */
import { ApiFailure, request } from "./client";
import { entryStatusSchema } from "@shared/contracts/entry-status";
import type { EntryStatus } from "@shared/domain/entry-status";
import { examSessionSchema } from "@shared/contracts/exam";
import type { ExamSession } from "@shared/domain/exam";
import type { ExamSchedule, EnrollmentStatus } from "@shared/domain/enrollment";
import { schedulePageSchema } from "@shared/contracts/schedules";
import type { DeviceCheckReport } from "@shared/domain/devices";
import { enrollmentStatusSchema, deviceCheckResponseSchema } from "@shared/contracts/exam-day";
import { serverClock, type ServerClock } from "@/lib/time/serverClock";
/** Existing "today" selection uses the desktop's local calendar, with explicit instants. */
export async function listTodaySchedules(day = new Date()): Promise<ExamSchedule[]> {
  const from = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const to = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  const schedules = new Map<string, ExamSchedule>();
  let totalCount: number | undefined;
  for (let page = 1; ; page++) {
    const query = new URLSearchParams({ from: from.toISOString(), to: to.toISOString(), page: String(page), pageSize: "20" });
    const response = await request(`/me/exam-schedules?${query}`, schedulePageSchema, { envelope: true, cache: "no-store" });
    totalCount ??= response.totalCount;
    if (response.totalCount !== totalCount || response.pageNumber !== page
      || response.totalPages !== Math.ceil(response.totalCount / response.pageSize)
      || response.items.length > response.pageSize || response.hasNextPage !== (page < response.totalPages)
      || (response.hasNextPage && response.items.length === 0)) throw new ApiFailure({ kind: "parse", status: 200 });
    for (const { schedule, seatCode } of response.items) {
      schedules.set(schedule.examScheduleId, {
        scheduleId: schedule.examScheduleId,
        enrollmentId: null,
        examName: schedule.examName?.trim() || "Unknown",
        subjectCode: "Unknown",
        subjectName: "Unknown",
        shiftStart: schedule.startsAt,
        shiftEnd: schedule.endsAt,
        checkInOpensAt: schedule.entryOpensAt,
        room: schedule.roomName?.trim() || "Unknown",
        seat: seatCode?.trim() || "Unknown",
        durationMinutes: null,
        status: null,
        scheduleStatus: schedule.status,
      });
    }
    if (!response.hasNextPage) {
      if (schedules.size !== totalCount) throw new ApiFailure({ kind: "parse", status: 200 });
      return [...schedules.values()];
    }
  }
}

/** Lấy trạng thái và đồng bộ đồng hồ theo `serverTime` của response. */
export async function getEnrollmentStatus(
  enrollmentId: string,
  clock: ServerClock = serverClock,
): Promise<EnrollmentStatus> {
  const sentAt = Date.now();
  const status = await request(`/exam-enrollments/${encodeURIComponent(enrollmentId)}`, enrollmentStatusSchema, { cache: "no-store" });
  clock.sync(status.serverTime, sentAt, Date.now());
  return status;
}

export async function getScheduleStatus(scheduleId: string, clock: Pick<ServerClock, "sync"> = serverClock, signal?: AbortSignal): Promise<EntryStatus> {
  const sentAt = Date.now();
  const status = await request(`/me/exam-schedules/${encodeURIComponent(scheduleId)}/entry-status`, entryStatusSchema, { envelope: true, cache: "no-store", signal });
  if (status.examScheduleId !== scheduleId) throw new ApiFailure({ kind: "parse", status: 200 });
  if (!signal?.aborted) clock.sync(status.serverTime, sentAt, Date.now());
  return status;
}

export function reportDeviceCheck(
  enrollmentId: string,
  body: DeviceCheckReport,
): Promise<{ flagged: boolean }> {
  return request(`/exam-enrollments/${enrollmentId}/device-check`, deviceCheckResponseSchema, {
    method: "POST",
    json: body,
  });
}

export function startEnrollment(enrollmentId: string): Promise<ExamSession> {
  return request(`/exam-enrollments/${enrollmentId}/start`, examSessionSchema, {
    method: "POST",
  });
}

/** 409 từ /start: đề chưa mở hoặc đã hết ca — màn TD-05 đọc lại trạng thái. */
export function isNotStartable(error: unknown): boolean {
  return (
    error instanceof ApiFailure && error.detail.kind === "server" && error.detail.status === 409
  );
}
