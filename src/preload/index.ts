import { IPC, type LearnableApi } from "@shared/contracts/desktop-api";
import { contextBridge, ipcRenderer } from "electron";
import type { RenewalOutcome, SignInPair } from "@shared/contracts/auth";
import { DEMO_IPC } from "@shared/contracts/demo-recovery";
import { PREFLIGHT_IPC, type ExamScope, type ScheduleScope, type SignedPolicy } from "@shared/contracts/preflight";
import { RESOURCE_IPC, type BlockedResource, type ResourceApi } from "@shared/contracts/resources";
import { LOCKDOWN_IPC, type LockdownApi, type LockdownState } from "@shared/contracts/lockdown";

const stateListeners = new Set<(state: LockdownState) => void>();
const deliverState = (_event: unknown, state: LockdownState) => {
  for (const listener of stateListeners) { try { listener(state); } catch { /* Isolate UI subscribers. */ } }
};
const lockdown: LockdownApi = {
  getState: () => ipcRenderer.invoke(LOCKDOWN_IPC.state),
  requestEntry: request => ipcRenderer.invoke(LOCKDOWN_IPC.entry, request),
  presentAdmission: request => ipcRenderer.invoke(LOCKDOWN_IPC.admission, request),
  presentSubmission: request => ipcRenderer.invoke(LOCKDOWN_IPC.submission, request),
  presentSessionStatus: request => ipcRenderer.invoke(LOCKDOWN_IPC.status, request),
  reportObservation: request => ipcRenderer.invoke(LOCKDOWN_IPC.observation, request),
  requestResume: request => ipcRenderer.invoke(LOCKDOWN_IPC.resume, request),
  requestStaffExit: request => ipcRenderer.invoke(LOCKDOWN_IPC.staffExit, request),
  admissionFailed: request => ipcRenderer.invoke(LOCKDOWN_IPC.failed, request),
  reconcileAttempt: request => ipcRenderer.invoke(LOCKDOWN_IPC.reconcile, request),
  confirmSubmission: request => ipcRenderer.invoke(LOCKDOWN_IPC.confirmSubmission, request),
  emergencyExit: request => ipcRenderer.invoke(LOCKDOWN_IPC.exit, request),
  resumeSignIn: request => ipcRenderer.invoke(LOCKDOWN_IPC.signIn, request),
  onState(listener) {
    if (!stateListeners.size) { ipcRenderer.on(LOCKDOWN_IPC.changed, deliverState); ipcRenderer.send(LOCKDOWN_IPC.subscribe); }
    stateListeners.add(listener);
    return () => {
      stateListeners.delete(listener);
      if (!stateListeners.size) { ipcRenderer.removeListener(LOCKDOWN_IPC.changed, deliverState); ipcRenderer.send(LOCKDOWN_IPC.unsubscribe); }
    };
  },
};

const blockedListeners = new Set<(blocked: BlockedResource) => void>();
const deliverBlocked = (_event: unknown, blocked: BlockedResource) => {
  for (const listener of blockedListeners) { try { listener(blocked); } catch { /* Isolate UI subscribers. */ } }
};
const resources: ResourceApi = {
  open: request => ipcRenderer.invoke(RESOURCE_IPC.open, request),
  close: request => ipcRenderer.invoke(RESOURCE_IPC.close, request),
  onBlocked(listener) {
    if (!blockedListeners.size) { ipcRenderer.on(RESOURCE_IPC.blocked, deliverBlocked); ipcRenderer.send(RESOURCE_IPC.subscribe); }
    blockedListeners.add(listener);
    return () => {
      blockedListeners.delete(listener);
      if (!blockedListeners.size) { ipcRenderer.removeListener(RESOURCE_IPC.blocked, deliverBlocked); ipcRenderer.send(RESOURCE_IPC.unsubscribe); }
    };
  },
};

/**
 * MỘT bề mặt API có tên, có kiểu — không bao giờ lộ ipcRenderer (§4).
 * Kênh phải khớp src/main/ipc.ts.
 */
const learnableApi = {
  lockdown,
  resources,
  preflight: {
    prepare: (scope: ExamScope, document: SignedPolicy) => ipcRenderer.invoke(PREFLIGHT_IPC.prepare, scope, document),
    prepareSchedule: (scope: ScheduleScope) => ipcRenderer.invoke(PREFLIGHT_IPC.prepareSchedule, scope),
    requestEntry: (id: string) => ipcRenderer.invoke(PREFLIGHT_IPC.entry, id),
  },
  demo: {
    start: () => ipcRenderer.invoke(DEMO_IPC.start),
    getState: () => ipcRenderer.invoke(DEMO_IPC.state),
    emergencyExit: (sessionId: string) => ipcRenderer.invoke(DEMO_IPC.exit, sessionId),
  },
  readToken: (): Promise<string | null> => ipcRenderer.invoke(IPC.tokenRead),
  writeToken: (pair: SignInPair): Promise<void> => ipcRenderer.invoke(IPC.tokenWrite, pair),
  renewToken: (refused: string): Promise<RenewalOutcome> => ipcRenderer.invoke(IPC.tokenRefused, refused),
  clearToken: (): Promise<void> => ipcRenderer.invoke(IPC.tokenClear),
  examStarted(): void {
    ipcRenderer.send(IPC.examStarted);
  },
  reportCameraState(state: "on" | "off"): void {
    ipcRenderer.send(IPC.cameraState, state);
  },
} satisfies LearnableApi;



contextBridge.exposeInMainWorld("learnable", learnableApi);
