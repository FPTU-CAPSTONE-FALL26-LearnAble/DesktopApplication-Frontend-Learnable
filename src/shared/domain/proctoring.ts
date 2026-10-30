export type ProctoringEventType =
  | "consent-given"
  | "camera-on"
  | "camera-off"
  | "window-blur"
  | "window-focus";

export interface ProctoringEvent {
  sessionId: string;
  type: ProctoringEventType;
  at: string; // ISO
}
