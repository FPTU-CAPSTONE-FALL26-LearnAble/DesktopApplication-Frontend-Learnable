import { IPC, type LearnableApi } from "@shared/contracts/desktop-api";
import { contextBridge, ipcRenderer } from "electron";

/**
 * MỘT bề mặt API có tên, có kiểu — không bao giờ lộ ipcRenderer (§4).
 * Kênh phải khớp src/main/ipc.ts.
 */
const learnableApi = {
  readToken: (): Promise<string | null> => ipcRenderer.invoke(IPC.tokenRead),
  writeToken: (token: string): Promise<void> => ipcRenderer.invoke(IPC.tokenWrite, token),
  clearToken: (): Promise<void> => ipcRenderer.invoke(IPC.tokenClear),
  examStarted(): void {
    ipcRenderer.send(IPC.examStarted);
  },
  examSubmitted(): void {
    ipcRenderer.send(IPC.examSubmitted);
  },
  reportCameraState(state: "on" | "off"): void {
    ipcRenderer.send(IPC.cameraState, state);
  },
} satisfies LearnableApi;



contextBridge.exposeInMainWorld("learnable", learnableApi);
