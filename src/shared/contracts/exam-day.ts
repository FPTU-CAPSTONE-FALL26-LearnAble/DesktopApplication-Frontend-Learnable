import { z } from "zod";
import { enrollmentStatusValues, type Enrollment, type EnrollmentStatus } from "../domain/enrollment";
import type { DeviceCheckReport } from "../domain/devices";
export const enrollmentStatusValueSchema = z.enum(enrollmentStatusValues);

export const enrollmentSchema = z.object({
  enrollmentId: z.string(),
  examName: z.string(),
  subjectCode: z.string(),
  subjectName: z.string(),
  /** Scheduled shift start; lecturer authorization is the separate examOpen flag. */
  shiftStart: z.string(),
  shiftEnd: z.string(),
  /** ISO — từ lúc này ca thi mới chọn được ở TD-02. */
  checkInOpensAt: z.string(),
  room: z.string(),
  seat: z.string(),
  durationMinutes: z.number(),
  status: enrollmentStatusValueSchema,
}) satisfies z.ZodType<Enrollment>;

export const enrollmentListSchema = z.object({ enrollments: z.array(enrollmentSchema) });

export const enrollmentStatusSchema = z.object({
  status: enrollmentStatusValueSchema,
  examOpen: z.boolean(),
  shiftEnded: z.boolean(),
  /** ISO — để đồng bộ đồng hồ (serverClock). */
  serverTime: z.string(),
  /** Có khi status = inProgress — để vào lại phiên (UC-18). */
  sessionId: z.string().optional(),
}) satisfies z.ZodType<EnrollmentStatus>;

export const deviceCheckReportSchema = z.object({
  cameraOk: z.boolean(),
  gestureAvailable: z.boolean(),
  audioOk: z.boolean(),
}) satisfies z.ZodType<DeviceCheckReport>;

export const deviceCheckResponseSchema = z.object({
  /** true khi không có camera → phiên vào hàng chờ xem lại (NFR 4.1, BR-07). */
  flagged: z.boolean(),
});
