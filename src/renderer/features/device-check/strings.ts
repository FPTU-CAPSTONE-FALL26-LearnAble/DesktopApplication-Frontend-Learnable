/**
 * FR-37 — copy riêng của device check (desktop-only, nên KHÔNG nằm trong
 * `shared/strings`). Dùng tiếng Anh theo hướng catalog mới của dự án.
 *
 * Hai nhóm:
 * - lời đọc TTS/aria-live (spec §8) — các khóa phẳng, hook dùng.
 * - `ui` — chữ hiển thị trên màn theo wireframe (docs/wireframes).
 */
import type { GestureSetup } from "@shared/domain/gestures";
import type {
  AudioErrorReason,
  CameraErrorReason,
} from "./machine/types";

/** "TWO_FINGERS" → "Two fingers": the exam service's codes read as plain words. */
const codeName = (code: string): string => {
  const words = code.toLowerCase().replaceAll("_", " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * What the student is told about the university's gesture configuration once the camera works: that the built-in
 * settings are in use, and each configured gesture the desktop ignores. Empty when there is nothing to say.
 */
function gestureNotices(setup: GestureSetup | undefined): string[] {
  if (!setup) return [];
  if (setup.source === "defaults")
    return ["Your university's gesture settings could not be loaded, so the built-in gesture settings are in use. The keyboard works as usual."];
  return setup.ignored.map(({ gestureCode, actionCode, reason }) => reason === "gesture"
    ? `${codeName(gestureCode)} is set to ${codeName(actionCode)}, but this computer cannot recognise that gesture. Use the keyboard for it.`
    : `${codeName(gestureCode)} is set to ${codeName(actionCode)}, which this exam player does not offer. Use the keyboard for it.`);
}

const cameraReasonText: Record<CameraErrorReason, string> = {
  "no-camera": "No camera found",
  "no-image": "No image",
  "no-person": "No person detected",
  "multiple-persons": "More than one person",
};

export const deviceCheck = {
  pageTitle: "Device check — LearnAble",
  waitingPageTitle: "Exam waiting — LearnAble",

  // ── Lời đọc theo từng màn (spec §8) ──────────────────────────────────────
  intro:
    "Device check. We will check your camera and your speakers. Press Ctrl+Enter to start. Press Ctrl+5 to hear this again.",
  checkingCamera: "Checking camera, please wait.",
  cameraOk:
    "Camera is working. One person detected. Press Ctrl+Enter to continue.",
  audioQuestion:
    "A test sound is playing. If you heard it, press Ctrl+1. If not, press Ctrl+2. Press Ctrl+5 to play it again.",
  done: "Device check complete. Going to the next step. Press Ctrl+Enter to go now.",
  handNotDetected: "Hand not detected. Keyboard input is now active.", // MSG15
  cameraSkipped:
    "Continuing without a camera. Keyboard input is now active. Your session will be flagged for review.",

  gestureNotices,
  /** Spoken on the camera result: hand detection is mentioned only when gesture input is offered. */
  cameraResult: (gestureAvailable: boolean, setup: GestureSetup | undefined): string => [
    deviceCheck.cameraOk,
    ...(gestureAvailable || setup?.settings.enabled === false ? [] : [deviceCheck.handNotDetected]),
    ...gestureNotices(setup),
  ].join(" "),

  deviceSwitch: (label: string, index: number, total: number): string =>
    `${label}, ${index} of ${total}.`,

  cameraReason: (reason: CameraErrorReason): string => cameraReasonText[reason],
  cameraError: (reason: CameraErrorReason): string =>
    `Camera problem. ${cameraReasonText[reason]}. Check your webcam and sit facing the screen, then press Ctrl+Enter to try again. You can also continue without a camera: your session will be flagged for review.`,
  audioError: (reason: AudioErrorReason, tried: number, total: number): string =>
    reason === "no-output"
      ? "No audio output device was found. Raise your hand to call the lecturer."
      : `Sound not confirmed. Outputs tried ${tried} of ${total}. Check that your headphones are plugged in and the volume is up, then press Ctrl+Enter to test again. If you still hear nothing, raise your hand to call the lecturer.`,

  reasonText: (reason: CameraErrorReason): string => cameraReasonText[reason],

  // ── Chữ hiển thị trên màn (canvas "FR-37 Device Check – Desktop") ─────────
  // Không dùng ký tự ✓ / ✕ / ⚠ trong chữ: trạng thái do icon + tông màu thể hiện,
  // còn chữ phải đọc được nguyên vẹn bằng screen reader.
  ui: {
    // Thanh trên cùng — placeholder cho tới khi nối dữ liệu phiên thi (TODO).
    topbar: {
      candidate: { id: "[STUDENT ID]", name: "[STUDENT NAME]" },
      connected: "Connected",
      examMeta: "[Exam name] · [Shift time]",
      deviceCheck: "Device check",
      waiting: "Waiting screen",
    },
    steps: { camera: "Camera", speakers: "Speakers", ready: "Ready" },
    stepsLabel: "Device check steps",
    locked: "locked",
    stepProblem: "problem",
    stepDone: "done",
    hints: {
      label: "Keyboard shortcuts",
      repeatGuide: "Repeat guide",
      repeatMessage: "Repeat message",
      switchCamera: "Switch camera",
      switchOutput: "Switch output",
      heard: "I hear it",
      notHeard: "I don’t hear it",
      playAgain: "Play sound again",
    },
    intro: {
      title: "Let’s check your devices",
      lead: "We check your camera, then your speakers or headphones. Each step is read aloud — you only need the keyboard.",
      rowCamera: "Sit facing the screen, alone in the frame",
      rowSpeakers: "Listen to a test sound, then confirm with a key",
      band: "Put on your headphones now.",
      start: "Start check",
    },
    camera: {
      title: "Camera check",
      checking: "Checking camera, please wait.",
      selectLabel: "Camera",
      previewLabel: "Live camera preview showing one person",
      resultsLabel: "Camera check results",
      imageReceived: "Image received",
      personInFrame: "Person in frame",
      handGesture: "Hand gesture input",
      passed: "Passed",
      personDetected: "1 person detected",
      gestureReady: "Ready — the keyboard works too",
      gestureKeyboard: "Keyboard only — hand not detected",
      gestureSettings: "Gesture settings",
      band: "Camera is working. One person detected.",
      continue: "Continue",
    },
    cameraError: {
      title: "Camera problem",
      lead: "Try again, or continue with the keyboard. Without a camera your session is flagged for review.",
      noImageCaption: {
        "no-camera": "No camera found",
        "no-image": "No image from the camera",
        "no-person": "No person in the camera image",
        "multiple-persons": "More than one person in the image",
      } satisfies Record<CameraErrorReason, string>,
      problemLabel: "Problem",
      camerasTriedLabel: "Cameras tried",
      howToFixLabel: "How to fix",
      fix: [
        "Check the webcam cable and remove any cover.",
        "Sit in front of the screen, alone in the frame.",
        "Try again. Still failing? Raise your hand to call the lecturer.",
      ],
      band: (attempt: number) =>
        `Camera check not passed · Attempt ${attempt}`,
      tryAgain: "Try again",
      continueWithout: "Continue without camera",
    },
    audio: {
      title: "Speaker check",
      lead: "A test sound is playing. Did you hear it?",
      outputLabel: "Output",
      playing: (attempt: number) => `Test sound playing · attempt ${attempt}`,
      play: "Play the test sound again",
      yes: "Yes, I hear it",
      no: "No, I don’t hear it",
      band: "If you choose No, the next output is tested automatically.",
    },
    audioError: {
      title: "No sound heard",
      lead: "You can’t continue until you can hear the test sound.",
      outputsTriedLabel: "Outputs tried",
      noneFound: "None found",
      howToFixLabel: "How to fix",
      fix: [
        "Plug the headphones in all the way.",
        "Turn the volume up with the keyboard volume keys.",
        "Test again. Still nothing? Raise your hand to call the lecturer.",
      ],
      band: (attempt: number) =>
        `Speaker check not passed · Attempt ${attempt}`,
      tryAgain: "Test again",
    },
    done: {
      title: "Your devices are ready",
      resultsLabel: "Device check results",
      camera: "Camera",
      cameraResult: "Working, you are in the frame",
      cameraSkippedResult: "No camera · keyboard input, session flagged",
      speakers: "Speakers",
      speakersResult: "Sound confirmed",
      input: "Input",
      inputGesture: "Hand gesture + keyboard",
      inputKeyboard: "Keyboard only",
      inputGesturesOff: "Keyboard — your university has turned hand gestures off",
      band: (seconds: number) =>
        `Moving on in ${seconds} seconds…`,
      goNow: "Complete device check",
    },
    tried: (count: number, total: number, labels: string[]) =>
      `${count} of ${total} — ${labels.join(", ")}`,
    device: {
      prev: (label: string) => `Previous ${label.toLowerCase()}`,
      next: (label: string) => `Next ${label.toLowerCase()}`,
      option: (label: string, index: number, total: number, suffix?: string) =>
        `${label} · ${index} of ${total}${suffix ? ` · ${suffix}` : ""}`,
      autoSelected: "auto-selected",
      systemDefault: "system default",
    },
  },

  // ── SCR-22 (bản tối thiểu) ───────────────────────────────────────────────
  waiting: {
    title: "Exam waiting",
    examName: "[Exam name]",
    subjectLabel: "Subject",
    subjectValue: "[Subject code — Subject name]",
    shiftLabel: "Shift",
    shiftValue: "[Date] · [Start – End time]",
    roomLabel: "Room",
    roomValue: "[Room]",
    seatLabel: "Seat",
    seatValue: "[Seat number]",
    // MSG12
    status: "You are checked in. The exam will start when the lecturer opens it.",
    repeat: "Repeat status",
  },
} as const;
