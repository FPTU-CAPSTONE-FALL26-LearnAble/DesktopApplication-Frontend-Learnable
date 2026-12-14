import { IPC, type LearnableApi } from "@shared/contracts/desktop-api";
import { contextBridge, ipcRenderer } from "electron";
import type { RenewalOutcome, SignInPair } from "@shared/contracts/auth";
import { DEMO_IPC } from "@shared/contracts/demo-recovery";
import { PREFLIGHT_IPC, type ScheduleScope } from "@shared/contracts/preflight";
import { RESOURCE_IPC, type BlockedResource, type ResourceApi } from "@shared/contracts/resources";
import { EXAM_AUDIO_IPC, type ExamAudioApi } from "@shared/contracts/exam-audio";
import { SHIFT_IMAGE_IPC, type ShiftImageApi } from "@shared/contracts/shift-image";
import { RECORDING_UPLOAD_IPC, type RecordingUploadApi } from "@shared/contracts/recording-upload";
import { PLANTUML_IPC, type PlantUmlApi } from "@shared/contracts/plantuml";
import { SCREEN_READER_IPC, type ScreenReaderApi } from "@shared/contracts/screen-reader";
import { LOCKDOWN_IPC, type LockdownApi, type LockdownState } from "@shared/contracts/lockdown";
import type { ActivitySignal } from "@shared/domain/activity";

const stateListeners = new Set<(state: LockdownState) => void>();
const deliverState = (_event: unknown, state: LockdownState) => {
  for (const listener of stateListeners) { try { listener(state); } catch { /* Isolate UI subscribers. */ } }
};
const activityListeners = new Set<(signal: ActivitySignal) => void>();
const deliverActivity = (_event: unknown, signal: ActivitySignal) => {
  for (const listener of activityListeners) { try { listener(signal); } catch { /* Isolate UI subscribers. */ } }
};
const lockdown: LockdownApi = {
  getState: () => ipcRenderer.invoke(LOCKDOWN_IPC.state),
  requestEntry: request => ipcRenderer.invoke(LOCKDOWN_IPC.entry, request),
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
  onActivity(listener) {
    if (!activityListeners.size) { ipcRenderer.on(LOCKDOWN_IPC.activity, deliverActivity); ipcRenderer.send(LOCKDOWN_IPC.activitySubscribe); }
    activityListeners.add(listener);
    return () => {
      activityListeners.delete(listener);
      if (!activityListeners.size) { ipcRenderer.removeListener(LOCKDOWN_IPC.activity, deliverActivity); ipcRenderer.send(LOCKDOWN_IPC.activityUnsubscribe); }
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

const screenReaderListeners = new Set<(active: boolean) => void>();
const deliverScreenReader = (_event: unknown, active: unknown) => {
  if (typeof active !== "boolean") return;
  for (const listener of screenReaderListeners) { try { listener(active); } catch { /* Isolate UI subscribers. */ } }
};
const screenReader: ScreenReaderApi = {
  active: () => ipcRenderer.invoke(SCREEN_READER_IPC.state),
  onChange(listener) {
    if (!screenReaderListeners.size) { ipcRenderer.on(SCREEN_READER_IPC.changed, deliverScreenReader); ipcRenderer.send(SCREEN_READER_IPC.subscribe); }
    screenReaderListeners.add(listener);
    return () => {
      screenReaderListeners.delete(listener);
      if (!screenReaderListeners.size) { ipcRenderer.removeListener(SCREEN_READER_IPC.changed, deliverScreenReader); ipcRenderer.send(SCREEN_READER_IPC.unsubscribe); }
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
  examAudio: {
    get: request => ipcRenderer.invoke(EXAM_AUDIO_IPC.get, request),
    screenReaderActive: () => ipcRenderer.invoke(EXAM_AUDIO_IPC.screenReader),
  } satisfies ExamAudioApi,
  shiftImage: {
    get: () => ipcRenderer.invoke(SHIFT_IMAGE_IPC.get),
  } satisfies ShiftImageApi,
  recording: {
    uploadSegment: request => ipcRenderer.invoke(RECORDING_UPLOAD_IPC.upload, request),
  } satisfies RecordingUploadApi,
  plantUml: {
    enabled: () => ipcRenderer.invoke(PLANTUML_IPC.enabled),
    render: request => ipcRenderer.invoke(PLANTUML_IPC.render, request),
  } satisfies PlantUmlApi,
  screenReader,
  preflight: {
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
