import { ipcMain } from "electron";
import type { AppWindow } from "../desktop-shell/app-window";
import { RECORDING_UPLOAD_IPC, segmentUploadRequestSchema, type SegmentUploadResult } from "@shared/contracts/recording-upload";
import { createRendererAuthorizer } from "../security/authorize-renderer";
import type { SegmentUploader } from "./segment-upload";

/** Camera segments the exam window hands main for presigned storage. A bad or untrusted request is a validation failure. */
export function registerRecordingUploadHandlers(upload: SegmentUploader, getWindow: () => AppWindow | null, rendererUrl: string) {
  const authorize = createRendererAuthorizer(getWindow, rendererUrl);
  ipcMain.handle(RECORDING_UPLOAD_IPC.upload, async (event, ...args: unknown[]): Promise<SegmentUploadResult> => {
    try {
      authorize(event);
      if (args.length !== 1) throw new Error("Denied");
      return await upload(segmentUploadRequestSchema.parse(args[0]));
    } catch { return { ok: false, failure: { kind: "validation", code: "DENIED" } }; }
  });
}
