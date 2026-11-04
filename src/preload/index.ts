import { IPC, type LearnableApi } from "@shared/contracts/desktop-api";
import { contextBridge, ipcRenderer } from "electron";
import { DEMO_IPC } from "@shared/contracts/demo-recovery";
import { PREFLIGHT_IPC, type PolicyScope, type SignedPolicy } from "@shared/contracts/preflight";

/**
 * MỘT bề mặt API có tên, có kiểu — không bao giờ lộ ipcRenderer (§4).
 * Kênh phải khớp src/main/ipc.ts.
 */
const learnableApi = {
  preflight: {
    prepare: (scope: PolicyScope, document: SignedPolicy) => ipcRenderer.invoke(PREFLIGHT_IPC.prepare, scope, document),
    requestEntry: (id: string) => ipcRenderer.invoke(PREFLIGHT_IPC.entry, id),
  },
  demo: {
    start: () => ipcRenderer.invoke(DEMO_IPC.start),
    getState: () => ipcRenderer.invoke(DEMO_IPC.state),
    emergencyExit: (sessionId: string) => ipcRenderer.invoke(DEMO_IPC.exit, sessionId),
  },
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
