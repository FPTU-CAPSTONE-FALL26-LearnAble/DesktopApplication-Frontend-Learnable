import { z } from "zod";

/**
 * A question's recorded audio, or one option's. Main downloads every clip of the admitted attempt into memory as soon
 * as it is admitted, because the exam service's links expire 10 minutes after each read and the exam window may not
 * reach the storage host while restricted. The renderer names a clip; it never supplies a URL.
 */
export const examAudioRequestSchema = z.union([
  z.object({
    attemptId: z.string().uuid(),
    questionId: z.string().uuid(),
    /** Absent for the question's own audio. */
    optionId: z.string().uuid().optional(),
  }).strict(),
  z.object({
    attemptId: z.string().uuid(),
    scenario: z.literal(true),
  }).strict(),
]);
export type ExamAudioRequest = z.infer<typeof examAudioRequestSchema>;

/** `NONE`: the clip does not exist or could not be downloaded. `DENIED`: not the admitted attempt, or a bad request. */
export type ExamAudioResult = { ok: true; type: string; bytes: Uint8Array } | { ok: false; error: "NONE" | "DENIED" };

export interface ExamAudioApi {
  get(request: ExamAudioRequest): Promise<ExamAudioResult>;
  /** Whether a screen reader (NVDA, Narrator) runs right now, as main's screen reader watch reports it. */
  screenReaderActive(): Promise<boolean>;
}

export const EXAM_AUDIO_IPC = { get: "exam-audio:get", screenReader: "exam-audio:screen-reader" } as const;
