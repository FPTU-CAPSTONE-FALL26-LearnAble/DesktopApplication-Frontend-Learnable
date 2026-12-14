import { z } from "zod";
import type { MonitoringHeartbeatResult } from "../domain/monitoring";

const isoDateTime = z.string().datetime({ offset: true });

/** POST /exam-attempts/{attemptId}/monitoring/heartbeat (Student only). */
export const monitoringHeartbeatResultSchema = z.object({
  serverTime: isoDateTime,
  lastSeenAt: isoDateTime,
  sequenceNumber: z.number().int().nonnegative(),
}) satisfies z.ZodType<MonitoringHeartbeatResult, z.ZodTypeDef, unknown>;
