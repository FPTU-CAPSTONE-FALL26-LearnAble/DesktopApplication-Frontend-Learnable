/**
 * Live monitoring heartbeat (backend ExamMonitoringController). Each accepted heartbeat moves the attempt's Last seen,
 * which is all the Examiner's Live Monitoring uses to show the student Online, Stale or Offline.
 */
import { ApiFailure, request } from "./client";
import { monitoringHeartbeatResultSchema } from "@shared/contracts/monitoring";
import type { MonitoringHeartbeat, MonitoringHeartbeatResult } from "@shared/domain/monitoring";

/**
 * Sends one heartbeat. The exam service keeps the first `clientSessionId` it sees for the attempt and refuses any other
 * with MONITORING_SESSION_CHANGED. A sequence number not above the stored one is accepted but changes nothing.
 */
export function postMonitoringHeartbeat(attemptId: string, heartbeat: MonitoringHeartbeat, signal?: AbortSignal): Promise<MonitoringHeartbeatResult> {
  return request(`/exam-attempts/${encodeURIComponent(attemptId)}/monitoring/heartbeat`, monitoringHeartbeatResultSchema, {
    method: "POST", json: heartbeat, envelope: true, cache: "no-store", signal,
  });
}

/**
 * What to do after a heartbeat failed.
 * `retry`: nothing was decided (outage, server fault, rate limit, unreadable reply); try again at the next beat.
 * `stop`: the exam service takes no heartbeats for this attempt from this device (attempt over, not this student's,
 * or another monitoring session owns it).
 */
export type MonitoringFailure = "retry" | "stop";
export function classifyMonitoringFailure(error: unknown): MonitoringFailure {
  if (!(error instanceof ApiFailure)) return "retry";
  const { kind, status } = error.detail;
  if (kind === "network" || kind === "parse" || kind === "storage") return "retry";
  if (kind === "server" && (status === undefined || status >= 500 || status === 429)) return "retry";
  return "stop";
}
