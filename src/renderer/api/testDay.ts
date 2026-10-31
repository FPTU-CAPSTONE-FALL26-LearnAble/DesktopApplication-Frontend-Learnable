/**
 * Hợp đồng ngày thi (Test-Day Implementation Plan §3) — CHƯA chốt với backend,
 * đang chạy trên MSW (mocks/testDay.ts). Đổi hợp đồng thì đổi ở đây + MSW.
 *
 * GET  /me/exam-enrollments?date=today     TD-02 — các ca thi hôm nay
 * GET  /exam-enrollments/:id                trạng thái (khi mở app, khi poll)
 * POST /exam-enrollments/:id/device-check   TD-04 — kết quả kiểm thiết bị
 * POST /exam-enrollments/:id/start          TD-05 — bắt đầu, trả về phiên thi;
 *                                           409 nếu đề chưa mở / đã hết ca
 * WS   /ws/enrollments/:id                  sự kiện đẩy (lib/realtime)
 */
import { ApiFailure, request } from "./client";
import { examSessionSchema } from "@shared/contracts/exam";
import type { ExamSession } from "@shared/domain/exam";
import type { Enrollment, EnrollmentStatus } from "@shared/domain/enrollment";
import type { DeviceCheckReport } from "@shared/domain/devices";
import { enrollmentListSchema, enrollmentStatusSchema, deviceCheckResponseSchema } from "@shared/contracts/exam-day";
import { serverClock, type ServerClock } from "@/lib/time/serverClock";
export function listTodayEnrollments(): Promise<Enrollment[]> {
  return request("/me/exam-enrollments?date=today", enrollmentListSchema).then(
    (r) => r.enrollments,
  );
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
