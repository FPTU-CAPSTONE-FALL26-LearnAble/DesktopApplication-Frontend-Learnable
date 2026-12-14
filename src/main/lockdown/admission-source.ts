import { attemptSnapshotSchema } from "@shared/contracts/attempt";
import { currentUserSchema } from "@shared/contracts/auth";
import { entryStatusSchema } from "@shared/contracts/entry-status";
import { permitsAdmission } from "@shared/domain/entry-status";
import type { AttemptReceipt } from "@shared/domain/attempt";
import { isStartRefusal, type StartRefusal } from "@shared/domain/start-refusal";
import { BackendError, createBackendClient, type BackendPorts } from "../preflight/backend-client";
import { refusalOf } from "../preflight/schedule-source";

/** A start refusal is the exam service's stable code itself; it is the only thing carried from a response body. */
export type AdmissionRefusal = "ineligible" | "not-found" | "unauthorized" | "unavailable" | "mismatch" | StartRefusal;
/** Why admission was not confirmed. Carries no response body beyond a start refusal's stable code. */
export class AdmissionRefused extends Error {
  constructor(readonly reason: AdmissionRefusal) { super(`Admission ${reason}`); this.name = "AdmissionRefused"; }
}
/** The attempt the existing backend started or returned, as main read it. Never supplied by the renderer. */
export interface AttemptIdentity {
  scheduleId: string; enrollmentId: string; attemptId: string;
  /** Epoch milliseconds from the backend deadline. */
  deadline: number; serverTime: number; status: "Active" | "Submitted" | "Cancelled";
}
/** Only a live or finished attempt can be admitted; a cancelled one is refused. */
export interface AdmittedAttempt extends AttemptIdentity { candidateId: string; status: "Active" | "Submitted" }
/** What main read when it asked for the attempt's outcome. `receipt` is the backend's persisted, unsigned receipt. */
export interface AttemptReceiptRead extends AttemptIdentity { candidateId: string; receipt: AttemptReceipt | null }
export interface AdmissionSource {
  /** Looks up the schedule's attempt read-only and starts it at most once. Concurrent calls share one outcome. */
  admit(scheduleId: string, signal?: AbortSignal): Promise<AdmittedAttempt>;
  /** Read-only lookup of the schedule's current attempt; can never start one. */
  attempt(scheduleId: string, signal?: AbortSignal): Promise<AttemptIdentity>;
  /**
   * Read-only: the schedule's attempt with its persisted receipt and the signed-in candidate. Authority is the
   * authenticated HTTPS read, not a signature (the backend does not sign receipts). Never submits or starts anything.
   */
  receipt(scheduleId: string, signal?: AbortSignal): Promise<AttemptReceiptRead>;
  /**
   * Who a freshly issued access token signs in as, read from the exam service with that token alone. It never renews
   * and never touches the stored session: the token is not the session's until main accepts it.
   */
  identify(accessToken: string, signal?: AbortSignal): Promise<{ candidateId: string; mustChangePassword: boolean }>;
}

type Read = AttemptIdentity & { receipt: AttemptReceipt | null };
const SMALL = 65_536, SNAPSHOT = 8 * 1024 * 1024, LOOKUPS = 3;

/**
 * Main's admission to an attempt, using the stored sign-in (ADR 0006). The attempt route is the same one an ordinary
 * client uses; the only difference is that creation is attempted at most once per admission and an ambiguous
 * failure is only ever answered with a read-only lookup. There is no fallback to an ordinary start.
 */
export function createAdmissionSource(ports: BackendPorts & { retryDelayMs?: number }): AdmissionSource {
  const client = createBackendClient(ports);
  /** Calls made with a token that is not the session's: a refusal of it is final and is never reported to the session. */
  const unsessioned = createBackendClient({ ...ports, refused: undefined });
  const inFlight = new Map<string, Promise<AdmittedAttempt>>();
  const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
  const route = (scheduleId: string) => `/me/exam-schedules/${encodeURIComponent(scheduleId)}/attempt`;

  async function signedIn(): Promise<string> {
    let token: string | null;
    try { token = await client.token(); } catch { throw new AdmissionRefused("unavailable"); }
    if (!token) throw new AdmissionRefused("unauthorized");
    return token;
  }
  function identity(scheduleId: string, data: unknown, allowCancelled = false): Read {
    const parsed = attemptSnapshotSchema.safeParse(data);
    if (!parsed.success) throw new AdmissionRefused("unavailable");
    const s = parsed.data;
    if (s.examScheduleId.toLowerCase() !== scheduleId.toLowerCase() || (s.status === "Cancelled" && !allowCancelled)) throw new AdmissionRefused("mismatch");
    return { scheduleId, enrollmentId: s.enrollmentId, attemptId: s.attemptId, deadline: Date.parse(s.deadlineAt), serverTime: Date.parse(s.serverNow), status: s.status, receipt: s.receipt };
  }
  /** One read-only lookup. `null` is a definitive absence; anything unclear is an error, never an absence. */
  async function lookup(scheduleId: string, token: string, signal?: AbortSignal, allowCancelled = false): Promise<Read | null> {
    for (let attempt = 1; ; attempt++) {
      try { return identity(scheduleId, await client.call("GET", route(scheduleId), token, SNAPSHOT, signal), allowCancelled); }
      catch (error) {
        if (error instanceof BackendError && error.kind === "http" && error.status === 404) return null;
        if (error instanceof AdmissionRefused) throw error;
        const reason = refusalOf(error);
        if (reason !== "unavailable" || signal?.aborted || attempt >= LOOKUPS) throw new AdmissionRefused(reason);
        await pause(ports.retryDelayMs ?? 300);
      }
    }
  }
  async function run(scheduleId: string, signal?: AbortSignal): Promise<AdmittedAttempt> {
    const token = await signedIn();
    const [statusData, meData] = await Promise.all([
      client.call("GET", `/me/exam-schedules/${encodeURIComponent(scheduleId)}/entry-status`, token, SMALL, signal),
      client.call("GET", "/auth/me", token, SMALL, signal),
    ]).catch(error => { throw new AdmissionRefused(refusalOf(error)); });
    const status = entryStatusSchema.safeParse(statusData), me = currentUserSchema.safeParse(meData);
    if (!status.success || !me.success || status.data.examScheduleId.toLowerCase() !== scheduleId.toLowerCase()) throw new AdmissionRefused("unavailable");
    if (me.data.role !== "Student" || me.data.mustChangePassword) throw new AdmissionRefused("unauthorized");
    // Room, attendance, seat, camera-policy and timing rules stay with the existing start route; this only mirrors its entry decision.
    if (!permitsAdmission(status.data)) throw new AdmissionRefused("ineligible");

    let found = await lookup(scheduleId, token, signal);
    if (!found) {
      try { found = identity(scheduleId, await client.call("POST", route(scheduleId), token, SNAPSHOT, signal)); }
      catch (error) {
        if (error instanceof AdmissionRefused) throw error;
        if (!(error instanceof BackendError) || error.kind === "config") throw new AdmissionRefused("unavailable");
        // The start route enforces room, attendance, seat, camera-policy and timing rules. A conflict carrying a known
        // start-refusal code is that typed refusal; any other definitive refusal means not eligible.
        if (error.kind === "http" && error.status === 409 && isStartRefusal(error.code)) throw new AdmissionRefused(error.code);
        // A conflict with no recognised code may mean another request won the race to create it, so the attempt is
        // looked up, never started again.
        if (error.kind === "http" && error.status !== 409) throw new AdmissionRefused(error.status === 401 ? "unauthorized" : error.status === 404 ? "unavailable" : "ineligible");
        // Creation may have committed. From here on only a lookup is allowed.
        found = await lookup(scheduleId, token, signal);
        if (!found) throw new AdmissionRefused("unavailable");
      }
    }
    if (found.enrollmentId !== status.data.enrollmentId || (status.data.attemptId && status.data.attemptId !== found.attemptId)) throw new AdmissionRefused("mismatch");
    const { receipt: _receipt, ...attempt } = found;
    return { ...attempt, status: attempt.status === "Submitted" ? "Submitted" : "Active", candidateId: me.data.userId };
  }
  return {
    admit(scheduleId, signal) {
      const key = scheduleId.toLowerCase();
      const existing = inFlight.get(key);
      if (existing) return existing;
      const pending = run(scheduleId, signal).finally(() => { inFlight.delete(key); });
      inFlight.set(key, pending);
      return pending;
    },
    async attempt(scheduleId, signal) {
      // A cancelled attempt is reported, not refused, so the lockdown can end as an interruption.
      const found = await lookup(scheduleId, await signedIn(), signal, true);
      if (!found) throw new AdmissionRefused("not-found");
      const { receipt: _receipt, ...attempt } = found;
      return attempt;
    },
    async receipt(scheduleId, signal) {
      const token = await signedIn();
      const [found, meData] = await Promise.all([
        lookup(scheduleId, token, signal),
        client.call("GET", "/auth/me", token, SMALL, signal).catch(error => { throw new AdmissionRefused(refusalOf(error)); }),
      ]);
      const me = currentUserSchema.safeParse(meData);
      if (!found) throw new AdmissionRefused("not-found");
      if (!me.success || me.data.role !== "Student") throw new AdmissionRefused("unauthorized");
      return { ...found, candidateId: me.data.userId };
    },
    async identify(accessToken, signal) {
      let data: unknown;
      try { data = await unsessioned.call("GET", "/auth/me", accessToken, SMALL, signal); }
      catch (error) {
        if (error instanceof BackendError && error.kind === "http" && (error.status === 401 || error.status === 403)) throw new AdmissionRefused("unauthorized");
        throw new AdmissionRefused("unavailable");
      }
      const me = currentUserSchema.safeParse(data);
      if (!me.success) throw new AdmissionRefused("unavailable");
      if (me.data.role !== "Student") throw new AdmissionRefused("unauthorized");
      return { candidateId: me.data.userId, mustChangePassword: me.data.mustChangePassword };
    },
  };
}
