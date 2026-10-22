/**
 * FR-37 — copy riêng của device check (desktop-only, nên KHÔNG nằm trong
 * `shared/strings`). Lời đọc bám theo spec §8; thông điệp MSG theo CLAUDE.md.
 * Dùng tiếng Anh theo hướng catalog mới của dự án.
 */
import type {
  AudioErrorReason,
  CameraErrorReason,
} from "./machine/types";

const cameraReasonText: Record<CameraErrorReason, string> = {
  "no-camera": "No camera found",
  "no-image": "No image",
  "no-person": "No person detected",
  "multiple-persons": "More than one person",
};

export const deviceCheck = {
  pageTitle: "Device check — LearnAble",
  title: "Device check",
  stepCamera: "Step 1 of 2 · Camera",
  stepAudio: "Step 2 of 2 · Speakers",

  // Lời đọc theo từng màn (spec §8).
  intro:
    "Device check. We will check your camera and your speakers. Press Ctrl+Enter to start. Press Ctrl+5 to hear this again.",
  checkingCamera: "Checking camera, please wait.",
  cameraOk:
    "Camera is working. One person detected. Press Ctrl+Enter to continue.",
  audioQuestion:
    "Step 2, speakers. A test sound will play now. If you heard it, press Ctrl+1. If not, press Ctrl+2. Press Ctrl+5 to play it again.",
  done: "Device check complete. Your camera and speakers are working. Going to the waiting screen. Press Ctrl+Enter to go now.",

  // MSG15 — model bàn tay không chạy, bàn phím vẫn hoạt động (không chặn).
  handNotDetected: "Hand not detected. Keyboard input is now active.",

  deviceSwitch: (label: string, index: number, total: number): string =>
    `${label}, ${index} of ${total}.`,

  cameraReason: (reason: CameraErrorReason): string => cameraReasonText[reason],
  cameraError: (reason: CameraErrorReason): string =>
    `Camera problem. ${cameraReasonText[reason]}. Check your webcam and sit facing the screen, then press Ctrl+Enter to try again. If it still fails, raise your hand to call the lecturer.`,
  audioError: (reason: AudioErrorReason, tried: number, total: number): string =>
    reason === "no-output"
      ? "No audio output device was found. Raise your hand to call the lecturer."
      : `Sound not confirmed. Outputs tried ${tried} of ${total}. Check that your headphones are plugged in and the volume is up, then press Ctrl+Enter to test again. If you still hear nothing, raise your hand to call the lecturer.`,

  // Nhãn điều khiển trên màn (BR-09: mọi phím tắt đều có control thật).
  start: "Start",
  continue: "Continue",
  tryAgain: "Try again",
  goNow: "Go now",
  heard: "I heard it",
  notHeard: "I did not hear it",
  replay: "Repeat",
  cameraSelectLabel: "Camera",
  outputSelectLabel: "Speaker",
  prevDevice: "Previous",
  nextDevice: "Next",
  keyboardHints:
    "Ctrl+Enter continue · Ctrl+5 repeat · Ctrl+←/→ switch device",
} as const;
