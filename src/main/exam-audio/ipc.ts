import { ipcMain } from "electron";
import type { BrowserWindow } from "electron";
import { EXAM_AUDIO_IPC, examAudioRequestSchema, type ExamAudioResult } from "@shared/contracts/exam-audio";
import { createRendererAuthorizer } from "../security/authorize-renderer";
import type { ExamAudioCache } from "./cache";

/**
 * Hands the exam window one clip of the attempt main admitted. The renderer names the question (and option); the
 * link, the download and the attempt check stay in main.
 */
export function registerExamAudioHandlers(cache: ExamAudioCache, admittedAttemptId: () => string | null, screenReader: () => boolean,
  getWindow: () => BrowserWindow | null, rendererUrl: string, log?: (...parts: unknown[]) => void) {
  const authorize = createRendererAuthorizer(getWindow, rendererUrl);
  ipcMain.handle(EXAM_AUDIO_IPC.get, async (event, ...args: unknown[]): Promise<ExamAudioResult> => {
    try {
      authorize(event);
      if (args.length !== 1) throw new Error("Denied");
      const request = examAudioRequestSchema.parse(args[0]);
      const admitted = admittedAttemptId();
      if (!admitted || admitted.toLowerCase() !== request.attemptId.toLowerCase()) throw new Error(`Denied: admitted ${admitted}, asked ${request.attemptId}`);
      const clip = "scenario" in request
        ? await cache.getScenario(request.attemptId)
        : await cache.get(request.attemptId, request.questionId, request.optionId);
      return clip ? { ok: true, type: clip.type, bytes: clip.bytes } : { ok: false, error: "NONE" };
    } catch (error) { log?.("get denied:", error); return { ok: false, error: "DENIED" }; }
  });
  ipcMain.handle(EXAM_AUDIO_IPC.screenReader, (event, ...args: unknown[]) => {
    try { authorize(event); return args.length === 0 && screenReader(); } catch { return false; }
  });
}
