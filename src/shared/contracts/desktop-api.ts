import type { DemoApi } from "./demo-recovery";
export const IPC = {
  examStarted: "exam:started",
  examSubmitted: "exam:submitted",
  cameraState: "camera:state",
  tokenRead: "token:read",
  tokenWrite: "token:write",
  tokenClear: "token:clear",
} as const;

export const MAX_TOKEN_LENGTH = 16_384;

export interface LearnableApi {
  demo: DemoApi;
  readToken(): Promise<string | null>;
  writeToken(token: string): Promise<void>;
  clearToken(): Promise<void>;
  examStarted(): void;
  examSubmitted(): void;
  reportCameraState(state: "on" | "off"): void;
}
