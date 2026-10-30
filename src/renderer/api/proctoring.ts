/** API-20 — POST /proctoring/events (RULE-08: minh bạch với sinh viên về giám sát) */
import { request } from "./client";
import { proctoringResponseSchema as okSchema } from "@shared/contracts/proctoring";
import type { ProctoringEvent } from "@shared/domain/proctoring";
export function logProctoringEvent(event: ProctoringEvent): Promise<{ logged: true }> {
  return request("/proctoring/events", okSchema, { method: "POST", json: event });
}
