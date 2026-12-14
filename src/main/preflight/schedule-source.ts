import { entryStatusSchema } from "@shared/contracts/entry-status";
import { currentUserSchema } from "@shared/contracts/auth";
import { schedulePageSchema } from "@shared/contracts/schedules";
import { BackendError, createBackendClient, type BackendPorts } from "./backend-client";
import type { ScheduleRefusal } from "@shared/contracts/preflight";
import { permitsReview } from "@shared/domain/entry-status";

/** A typed reason review was declined. Carries no response body. */
export class ScheduleRefused extends Error {
  constructor(readonly reason: ScheduleRefusal) { super(`Schedule review ${reason}`); this.name = "ScheduleRefused"; }
}
export interface ScheduleIdentity { scheduleId: string; enrollmentId: string; candidateId: string }
/**
 * What a review learns about a schedule. `windowEndsAt` is when the schedule's shift ends, in this computer's wall
 * clock (corrected by the service's own time). The service never lets an attempt's deadline, extra time included,
 * pass the shift end, so it bounds the restriction lease. Absent when the schedule list could not be read.
 */
export type ScheduleReview = ScheduleIdentity & { windowEndsAt?: number };
export interface ScheduleSource { read(scheduleId: string): Promise<ScheduleReview> }

const MAX_BYTES = 65_536;
const HOUR = 3_600_000;

/**
 * The shift end of one schedule from the student's own schedule list (there is no single-schedule read). Any failure,
 * or a schedule missing from the list, gives `undefined`: the lease then falls back to its ceiling and review goes on.
 */
async function readWindowEnd(get: (path: string) => Promise<unknown>, scheduleId: string, serverTime: string, now: number): Promise<number | undefined> {
  try {
    // Shifts still running from 12 hours ago up to those starting within a day; the backend filters on overlap.
    const query = `from=${encodeURIComponent(new Date(now - 12 * HOUR).toISOString())}&to=${encodeURIComponent(new Date(now + 24 * HOUR).toISOString())}&pageSize=50`;
    const page = schedulePageSchema.safeParse(await get(`/me/exam-schedules?${query}`));
    const item = page.success ? page.data.items.find(entry => entry.schedule.examScheduleId.toLowerCase() === scheduleId.toLowerCase()) : undefined;
    const endsAt = item ? Date.parse(item.schedule.endsAt) : Number.NaN, server = Date.parse(serverTime);
    return Number.isFinite(endsAt) && Number.isFinite(server) ? now + (endsAt - server) : undefined;
  } catch { return undefined; }
}

/** Maps a backend failure to a typed refusal. Nothing from the response body is carried. */
export function refusalOf(error: unknown): ScheduleRefusal {
  if (error instanceof ScheduleRefused) return error.reason;
  if (error instanceof BackendError && error.kind === "http") return error.status === 404 ? "not-found" : error.status === 401 || error.status === 403 ? "unauthorized" : "unavailable";
  return "unavailable";
}

/**
 * Main's own authenticated reads of the existing backend: entry status for the schedule and the signed-in student.
 * The stored sign-in never leaves main. Nothing here is signed evidence; it is a weaker trust model (see ADR 0006).
 */
export function createScheduleSource(ports: BackendPorts & { now?: () => number }): ScheduleSource {
  const client = createBackendClient(ports);
  const get = async (path: string, token: string) => { try { return await client.call("GET", path, token, MAX_BYTES); } catch (error) { throw new ScheduleRefused(refusalOf(error)); } };
  return {
    async read(scheduleId) {
      let token: string | null;
      try { token = await client.token(); } catch { throw new ScheduleRefused("unavailable"); }
      if (!token) throw new ScheduleRefused("unauthorized");
      const [statusData, meData] = await Promise.all([get(`/me/exam-schedules/${encodeURIComponent(scheduleId)}/entry-status`, token), get("/auth/me", token)]);
      const status = entryStatusSchema.safeParse(statusData), me = currentUserSchema.safeParse(meData);
      if (!status.success || !me.success || status.data.examScheduleId.toLowerCase() !== scheduleId.toLowerCase()) throw new ScheduleRefused("unavailable");
      if (me.data.role !== "Student" || me.data.mustChangePassword) throw new ScheduleRefused("unauthorized");
      if (!permitsReview(status.data)) throw new ScheduleRefused("ineligible");
      const windowEndsAt = await readWindowEnd(path => client.call("GET", path, token, MAX_BYTES), scheduleId, status.data.serverTime, (ports.now ?? Date.now)());
      return { scheduleId, enrollmentId: status.data.enrollmentId, candidateId: me.data.userId, ...(windowEndsAt === undefined ? {} : { windowEndsAt }) };
    },
  };
}
