import { z } from "zod";
import type { EntryStatus } from "../domain/entry-status";

/** Existing backend entry decision; attendance and attempt identity stay independent. */
export const entryStatusSchema = z.object({
  examScheduleId: z.string().uuid(),
  enrollmentId: z.string().uuid(),
  state: z.enum(["NotCheckedIn", "WaitingForOpen", "ReadyToStart", "InProgress", "Submitted", "CheckedOut", "Unavailable"]),
  canEnterWaitingRoom: z.boolean(),
  canStartExam: z.boolean(),
  scheduleStatus: z.enum(["Draft", "Published", "Open", "Closed", "Cancelled"]),
  attendanceStatus: z.enum(["NotCheckedIn", "Present", "Absent", "CheckedOut"]),
  openedAt: z.string().datetime({ offset: true }).nullable(),
  attemptId: z.string().uuid().nullable(),
  serverTime: z.string().datetime({ offset: true }),
  messageCode: z.string().min(1),
  announcementText: z.string().min(1),
}) satisfies z.ZodType<EntryStatus>;
