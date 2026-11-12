import { entryStatusSchema } from "@shared/contracts/entry-status";
import { currentUserSchema } from "@shared/contracts/auth";
import { BackendError, createBackendClient, type BackendPorts } from "./backend-client";
import type { ScheduleRefusal } from "@shared/contracts/preflight";
import { permitsReview } from "@shared/domain/entry-status";

/** A typed reason review was declined. Carries no response body. */
export class ScheduleRefused extends Error {
  constructor(readonly reason: ScheduleRefusal) { super(`Schedule review ${reason}`); this.name = "ScheduleRefused"; }
}
export interface ScheduleIdentity { scheduleId: string; enrollmentId: string; candidateId: string }
export interface ScheduleSource { read(scheduleId: string): Promise<ScheduleIdentity> }

const MAX_BYTES = 65_536;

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
export function createScheduleSource(ports: BackendPorts): ScheduleSource {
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
      return { scheduleId, enrollmentId: status.data.enrollmentId, candidateId: me.data.userId };
    },
  };
}
