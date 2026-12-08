import type { DemoApi } from "./demo-recovery";
import type { RenewalOutcome, SignInPair } from "./auth";
import type { PreflightApi } from "./preflight";
import type { LockdownApi } from "./lockdown";
import type { ResourceApi } from "./resources";
import type { ExamAudioApi } from "./exam-audio";
import type { ShiftImageApi } from "./shift-image";
import type { PlantUmlApi } from "./plantuml";
import type { RecordingUploadApi } from "./recording-upload";
import type { ScreenReaderApi } from "./screen-reader";
export const IPC = {
  examStarted: "exam:started",
  cameraState: "camera:state",
  tokenRead: "token:read",
  tokenWrite: "token:write",
  tokenClear: "token:clear",
  tokenRefused: "token:refused",
} as const;

export const MAX_TOKEN_LENGTH = 16_384;

export interface LearnableApi {
  lockdown: LockdownApi;
  resources: ResourceApi;
  /** The admitted attempt's question and option audio, held by main. */
  examAudio: ExamAudioApi;
  /** The admitted schedule's shift image for the player header, held by main. */
  shiftImage: ShiftImageApi;
  /** Proctoring camera segments sent by main to presigned storage, which the restricted exam window cannot reach. */
  recording: RecordingUploadApi;
  /** Diagram previews of PlantUML answers, drawn by main on the configured server. */
  plantUml: PlantUmlApi;
  /** Whether a screen reader runs, for Read aloud. */
  screenReader: ScreenReaderApi;
  preflight: PreflightApi;
  demo: DemoApi;
  /** A currently valid access token from main's sign-in session; main renews it first when little validity remains. */
  readToken(): Promise<string | null>;
  /** Hands main a freshly issued pair. The refresh token is never handed back. */
  writeToken(pair: SignInPair): Promise<void>;
  /** Reports that the exam service refused `token`; main renews once and says whether to retry, sign out or wait. */
  renewToken(refused: string): Promise<RenewalOutcome>;
  /** Signs out: main ends the session on the exam service (best effort) and clears the vault. */
  clearToken(): Promise<void>;
  examStarted(): void;
  reportCameraState(state: "on" | "off"): void;
}
