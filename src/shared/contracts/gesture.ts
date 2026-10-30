import { z } from "zod";
export interface GestureEvent {
  sessionId: string;
  gesture: string;
  action: "next" | "prev" | "confirm";
  at: string; // ISO
}

export const gestureResponseSchema = z.object({ logged: z.literal(true) });
