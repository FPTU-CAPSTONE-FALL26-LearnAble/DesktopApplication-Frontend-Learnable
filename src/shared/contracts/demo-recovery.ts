export type DemoReason = "emergency-exit" | "demo-limit" | "lease-limit" | "watchdog-failed" | "arming-failed" | "lease-closed";
export interface DemoState {
  phase: "idle" | "arming" | "active" | "released";
  sequence: number;
  restrictionFree: true;
  sessionId: string | null;
  deadline: number | null;
  reason: DemoReason | null;
}
export interface DemoObservation {
  sequence: number;
  sessionId: string | null;
  utc: string;
  elapsedMs: number;
  source: "main";
  type: DemoState["phase"];
  reason: DemoReason | null;
}
export interface DemoApi {
  start(): Promise<DemoState>;
  getState(): Promise<DemoState>;
  emergencyExit(sessionId: string): Promise<DemoState>;
}
export const DEMO_IPC = { start: "demo:start", state: "demo:state", exit: "demo:emergency-exit" } as const;
