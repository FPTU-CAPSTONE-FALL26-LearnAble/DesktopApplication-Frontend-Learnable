import { z } from "zod";

/**
 * GET /me/exam-schedules/{scheduleId}/shift-image (Student only): a signed storage link to the image the examiner
 * set for the student's exam shift, valid 10 minutes. 404 when the shift has none or the student is not enrolled.
 */
export const shiftImageLinkSchema = z.object({
  url: z.string().url(),
  expiresAt: z.string().datetime({ offset: true }),
});
export type ShiftImageLink = z.infer<typeof shiftImageLinkSchema>;

/** Image types the header shows. SVG is left out: it is a document, not a picture. */
export const SHIFT_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;

/**
 * The admitted schedule's shift image, downloaded by main: the restricted exam window may not reach the storage host.
 * `NONE`: no image, or it could not be downloaded. `DENIED`: no admitted schedule, or an untrusted caller.
 */
export type ShiftImageResult = { ok: true; type: string; bytes: Uint8Array } | { ok: false; error: "NONE" | "DENIED" };

export interface ShiftImageApi {
  /** The image of the schedule main admitted. The renderer names nothing; main knows the schedule. */
  get(): Promise<ShiftImageResult>;
}

export const SHIFT_IMAGE_IPC = { get: "shift-image:get" } as const;
