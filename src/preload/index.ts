import { contextBridge, ipcRenderer } from "electron";

/**
 * MỘT bề mặt API có tên, có kiểu — không bao giờ lộ ipcRenderer (§4).
 * Kênh phải khớp src/main/ipc.ts.
 */
const learnableApi = {
  examStarted(): void {
    ipcRenderer.send("exam:started");
  },
  examSubmitted(): void {
    ipcRenderer.send("exam:submitted");
  },
  reportCameraState(state: "on" | "off"): void {
    ipcRenderer.send("camera:state", state);
  },
} as const;

export type LearnableApi = typeof learnableApi;

contextBridge.exposeInMainWorld("learnable", learnableApi);
