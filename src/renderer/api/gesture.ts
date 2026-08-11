import { z } from "zod";
import { request } from "@/api/client";

/**
 * API-08 — POST /gesture/events
 * Theo đề xuất §11 mục 1 (chờ BA sign-off): nhận diện chạy CLIENT-SIDE bằng
 * MediaPipe; endpoint này chỉ là LOG tần suất thấp nuôi nhật ký tương tác
 * của giám thị (FR-21) — không phải nhận diện phía server.
 */

const okSchema = z.object({ logged: z.literal(true) });

export interface GestureEvent {
  sessionId: string;
  gesture: string;
  action: "next" | "prev" | "confirm";
  at: string; // ISO
}

export function logGestureEvent(event: GestureEvent): Promise<{ logged: true }> {
  return request("/gesture/events", okSchema, { method: "POST", json: event });
}
