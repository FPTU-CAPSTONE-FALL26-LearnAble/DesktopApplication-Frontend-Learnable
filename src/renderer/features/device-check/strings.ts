/**
 * FR-37 — copy riêng của device check (desktop-only, nên KHÔNG nằm trong
 * `shared/strings`). Dùng tiếng Anh theo hướng catalog mới của dự án.
 *
 * Hai nhóm:
 * - lời đọc TTS/aria-live (spec §8) — các khóa phẳng, hook dùng.
 * - `ui` — chữ hiển thị trên màn theo wireframe (docs/wireframes).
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
  waitingPageTitle: "Exam waiting — LearnAble",

  // ── Lời đọc theo từng màn (spec §8) ──────────────────────────────────────
  intro:
    "Device check. We will check your camera and your speakers. Press Ctrl+Enter to start. Press Ctrl+5 to hear this again.",
  checkingCamera: "Checking camera, please wait.",
  cameraOk:
    "Camera is working. One person detected. Press Ctrl+Enter to continue.",
  audioQuestion:
    "A test sound is playing. If you heard it, press Ctrl+1. If not, press Ctrl+2. Press Ctrl+5 to play it again.",
  done: "Device check complete. Your camera and speakers are working. Going to the waiting screen. Press Ctrl+Enter to go now.",
  handNotDetected: "Hand not detected. Keyboard input is now active.", // MSG15

  deviceSwitch: (label: string, index: number, total: number): string =>
    `${label}, ${index} of ${total}.`,

  cameraReason: (reason: CameraErrorReason): string => cameraReasonText[reason],
  cameraError: (reason: CameraErrorReason): string =>
    `Camera problem. ${cameraReasonText[reason]}. Check your webcam and sit facing the screen, then press Ctrl+Enter to try again. If it still fails, raise your hand to call the lecturer.`,
  audioError: (reason: AudioErrorReason, tried: number, total: number): string =>
    reason === "no-output"
      ? "No audio output device was found. Raise your hand to call the lecturer."
      : `Sound not confirmed. Outputs tried ${tried} of ${total}. Check that your headphones are plugged in and the volume is up, then press Ctrl+Enter to test again. If you still hear nothing, raise your hand to call the lecturer.`,

  reasonText: (reason: CameraErrorReason): string => cameraReasonText[reason],

  // ── Chữ hiển thị trên màn (wireframe) ────────────────────────────────────
  ui: {
    // Thanh trên cùng — placeholder cho tới khi nối dữ liệu phiên thi (TODO).
    topbar: {
      studentId: "[Student ID]",
      connected: "Connected",
      examMeta: "[Exam name] · [Shift time]",
      deviceCheck: "Device check",
      waiting: "Waiting screen",
    },
    steps: { camera: "Camera", speakers: "Speakers", ready: "Ready" },
    locked: "locked",
    intro: {
      title: "Let’s check your devices",
      lead: "We check your camera and your speakers or headphones. Each step is read aloud. You only need the keyboard.",
      colStep: "Step",
      colCheck: "Check",
      colWhat: "What you do",
      rowCamera: "Sit facing the screen",
      rowSpeakers: "Listen to a test sound, confirm with a key",
      band: "Put on your headphones now.",
      start: "Start check",
    },
    camera: {
      title: "Camera check",
      selectLabel: "Camera",
      switchLabel: "Switch",
      previewLabel: "Live camera preview",
      personLabel: (n: number) => `Person ${n}`,
      colCheck: "Check",
      colResult: "Result",
      imageReceived: "Image received",
      personInFrame: "Person in frame",
      handGesture: "Hand gesture input",
      passed: "✓ Passed",
      personDetected: "✓ 1 person detected",
      gestureReady: "Ready",
      gestureKeyboard: "Keyboard only — MSG15",
      band: "✓ Camera is working",
      continue: "Continue",
    },
    cameraError: {
      title: "Camera problem",
      lead: "You cannot go to the waiting screen until the camera works.",
      noImage: "[No image]",
      problemLabel: "Problem",
      camerasTriedLabel: "Cameras tried",
      howToFixLabel: "How to fix",
      fix: [
        "Check the webcam cable and remove any cover.",
        "Sit in front of the screen, alone in the frame.",
        "Try again. Still failing? Raise your hand to call the lecturer.",
      ],
      band: (attempt: number) =>
        `✕ Camera check not passed · Attempt ${attempt}`,
      tryAgain: "Try again",
    },
    audio: {
      title: "Speaker check",
      lead: "A test sound is playing. Did you hear it?",
      outputLabel: "Output",
      switchLabel: "Switch",
      playing: (attempt: number) => `Test sound playing… attempt ${attempt}`,
      play: "Play the test sound again",
      yes: "Yes, I hear it",
      no: "No, I don’t hear it",
      band: "“No” → the next output is tested automatically · all outputs tried → Not passed",
    },
    audioError: {
      title: "No sound heard",
      lead: "You cannot go to the waiting screen until you can hear the test sound.",
      outputsTriedLabel: "Outputs tried",
      noneFound: "None found",
      howToFixLabel: "How to fix",
      fix: [
        "Plug the headphones in all the way.",
        "Turn the volume up with the keyboard volume keys.",
        "Test again. Still nothing? Raise your hand to call the lecturer.",
      ],
      band: (attempt: number) =>
        `✕ Speaker check not passed · Attempt ${attempt}`,
      tryAgain: "Test again",
    },
    done: {
      title: "Your devices are ready",
      colDevice: "Device",
      colResult: "Result",
      camera: "Camera",
      cameraResult: "✓ Working, you are in the frame",
      speakers: "Speakers",
      speakersResult: "✓ Sound confirmed",
      input: "Input",
      inputGesture: "Hand gesture + keyboard",
      inputKeyboard: "Keyboard only",
      band: (seconds: number) =>
        `✓ Opening the waiting screen in ${seconds} seconds…`,
      goNow: "Go to waiting screen",
    },
    device: { prev: "Previous", next: "Next" },
  },

  // ── SCR-22 (bản tối thiểu) ───────────────────────────────────────────────
  waiting: {
    title: "Exam waiting",
    banner: "Exam waiting screen",
    checkedInAt: (time: string) => `Checked in at ${time}`,
    examName: "[Exam name]",
    subjectLabel: "Subject",
    subjectValue: "[Subject code – Subject name]",
    shiftLabel: "Shift",
    shiftValue: "[Date] · [Start – End time]",
    roomLabel: "Room",
    roomValue: "[Room]",
    seatLabel: "Seat",
    seatValue: "[Seat number]",
    // MSG12
    status: "✓ You are checked in. The exam will start when the lecturer opens it.",
    footnote:
      "When the lecturer opens the exam: “The exam has started…” (MSG13) → Exam Taking (SCR-23)",
    repeat: "Repeat status",
  },
} as const;
