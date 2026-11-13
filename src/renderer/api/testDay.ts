/**
 * Discovery consumes the verified backend schedule contract; entry status uses the authoritative schedule read.
 * Entry is polled from /me/exam-schedules/:id/entry-status. The desktop opens no WebSocket.
 */
import { ApiFailure, request } from "./client";
import { entryStatusSchema } from "@shared/contracts/entry-status";
import type { EntryStatus } from "@shared/domain/entry-status";
import type { ExamSchedule } from "@shared/domain/enrollment";
import { schedulePageSchema } from "@shared/contracts/schedules";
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
        examName: schedule.examName?.trim() || "Unknown",
        subjectCode: "Unknown",
        subjectName: "Unknown",
        shiftStart: schedule.startsAt,
        shiftEnd: schedule.endsAt,
        checkInOpensAt: schedule.entryOpensAt,
        room: schedule.roomName?.trim() || "Unknown",
        seat: seatCode?.trim() || "Unknown",
        durationMinutes: null,
        scheduleStatus: schedule.status,
      });
    }
    if (!response.hasNextPage) {
      if (schedules.size !== totalCount) throw new ApiFailure({ kind: "parse", status: 200 });
      return [...schedules.values()];
    }
  }
}

export async function getScheduleStatus(scheduleId: string, clock: Pick<ServerClock, "sync"> = serverClock, signal?: AbortSignal): Promise<EntryStatus> {
  const sentAt = Date.now();
  const status = await request(`/me/exam-schedules/${encodeURIComponent(scheduleId)}/entry-status`, entryStatusSchema, { envelope: true, cache: "no-store", signal });
  if (status.examScheduleId !== scheduleId) throw new ApiFailure({ kind: "parse", status: 200 });
  if (!signal?.aborted) clock.sync(status.serverTime, sentAt, Date.now());
  return status;
}
