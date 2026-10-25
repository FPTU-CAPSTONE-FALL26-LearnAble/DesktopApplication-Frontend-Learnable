import { z } from "zod";
import { ApiFailure, request } from "@/api/client";
import { examSessionSchema, type ExamSession } from "@/api/exam";
import { serverClock, type ServerClock } from "@/lib/time/serverClock";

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

export const enrollmentStatusValues = [
  "notCheckedIn",
  "checkedIn",
  "devicesChecked",
  "inProgress",
  "submitted",
  "checkedOut",
  "cancelled",
] as const;
export const enrollmentStatusValueSchema = z.enum(enrollmentStatusValues);
export type EnrollmentStatusValue = z.infer<typeof enrollmentStatusValueSchema>;

export const enrollmentSchema = z.object({
  enrollmentId: z.string(),
  examName: z.string(),
  subjectCode: z.string(),
  subjectName: z.string(),
  /** ISO — mốc mở đề tự động (BR-11 mới). */
  shiftStart: z.string(),
  shiftEnd: z.string(),
  /** ISO — từ lúc này ca thi mới chọn được ở TD-02. */
  checkInOpensAt: z.string(),
  room: z.string(),
  seat: z.string(),
  durationMinutes: z.number(),
  status: enrollmentStatusValueSchema,
});
export type Enrollment = z.infer<typeof enrollmentSchema>;

const enrollmentListSchema = z.object({ enrollments: z.array(enrollmentSchema) });

export const enrollmentStatusSchema = z.object({
  status: enrollmentStatusValueSchema,
  examOpen: z.boolean(),
  shiftEnded: z.boolean(),
  /** ISO — để đồng bộ đồng hồ (serverClock). */
  serverTime: z.string(),
  /** Có khi status = inProgress — để vào lại phiên (UC-18). */
  sessionId: z.string().optional(),
});
export type EnrollmentStatus = z.infer<typeof enrollmentStatusSchema>;

export const deviceCheckReportSchema = z.object({
  cameraOk: z.boolean(),
  gestureAvailable: z.boolean(),
  audioOk: z.boolean(),
});
export type DeviceCheckReport = z.infer<typeof deviceCheckReportSchema>;

const deviceCheckResponseSchema = z.object({
  /** true khi không có camera → phiên vào hàng chờ xem lại (NFR 4.1, BR-07). */
  flagged: z.boolean(),
});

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
  const status = await request(`/exam-enrollments/${enrollmentId}`, enrollmentStatusSchema);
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
