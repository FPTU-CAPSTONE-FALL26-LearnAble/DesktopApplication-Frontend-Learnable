import { z } from "zod";
import { request } from "@/api/client";

/** API-20 — POST /proctoring/events (RULE-08: minh bạch với sinh viên về giám sát) */

const okSchema = z.object({ logged: z.literal(true) });

export type ProctoringEventType =
  | "consent-given"
  | "camera-on"
  | "camera-off"
  | "window-blur"
  | "window-focus";

export interface ProctoringEvent {
  sessionId: string;
  type: ProctoringEventType;
  at: string; // ISO
}

export function logProctoringEvent(event: ProctoringEvent): Promise<{ logged: true }> {
  return request("/proctoring/events", okSchema, { method: "POST", json: event });
}
