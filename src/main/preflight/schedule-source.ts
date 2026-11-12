import { entryStatusSchema } from "@shared/contracts/entry-status";
import { currentUserSchema } from "@shared/contracts/auth";
import { apiResponseEnvelopeSchema } from "@shared/contracts/http";
import type { ScheduleRefusal } from "@shared/contracts/preflight";
import { permitsReview } from "@shared/domain/entry-status";

/** A typed reason review was declined. Carries no response body. */
export class ScheduleRefused extends Error {
  constructor(readonly reason: ScheduleRefusal) { super(`Schedule review ${reason}`); this.name = "ScheduleRefused"; }
}
export interface ScheduleIdentity { scheduleId: string; enrollmentId: string; candidateId: string }
export interface ScheduleSource { read(scheduleId: string): Promise<ScheduleIdentity> }

const MAX_BYTES = 65_536;

/**
 * Main's own authenticated reads of the existing backend: entry status for the schedule and the signed-in student.
 * The stored sign-in never leaves main. Nothing here is signed evidence; it is a weaker trust model (see ADR 0006).
 */
export function createScheduleSource(ports: { baseUrl: string; token(): Promise<string | null>; fetch: typeof fetch; timeoutMs?: number }): ScheduleSource {
  function endpoint(): string {
    let url: URL;
    try { url = new URL(ports.baseUrl); } catch { throw new ScheduleRefused("unavailable"); }
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw new ScheduleRefused("unavailable");
    return ports.baseUrl.replace(/\/+$/, "");
  }
  async function get(path: string, token: string): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ports.timeoutMs ?? 10_000);
    try {
      let response: Response;
      try {
        response = await ports.fetch(`${endpoint()}${path}`, { method: "GET", signal: controller.signal, redirect: "error", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
      } catch (error) { throw error instanceof ScheduleRefused ? error : new ScheduleRefused("unavailable"); }
      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        throw new ScheduleRefused(response.status === 404 ? "not-found" : response.status === 401 || response.status === 403 ? "unauthorized" : "unavailable");
      }
      try {
        const text = await response.text();
        if (text.length > MAX_BYTES) throw new Error("oversized");
        const body = apiResponseEnvelopeSchema.parse(JSON.parse(text));
        if (!body.success) throw new Error("unsuccessful");
        return body.data;
      } catch { throw new ScheduleRefused("unavailable"); }
    } finally { clearTimeout(timer); }
  }
  return {
    async read(scheduleId) {
      // Validate the endpoint before the sign-in is read or sent anywhere.
      endpoint();
      let token: string | null;
      try { token = await ports.token(); } catch { throw new ScheduleRefused("unavailable"); }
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
