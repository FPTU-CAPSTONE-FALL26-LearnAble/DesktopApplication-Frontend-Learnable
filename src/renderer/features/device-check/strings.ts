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
    "Camera first, then sound. It takes about a minute. Put on your headphones now. Press Ctrl+Enter to start. Press Ctrl+5 to hear this again.",
  checkingCamera: "Checking camera, please wait.",
  cameraOk: "You are in the frame. Press Ctrl+Enter to continue.",
  /** Spoken when the speaker step opens and every 15 s without an answer; names the output being tested. */
  audioQuestion: (output?: string): string =>
    `Did you hear the test sound?${output ? ` It is playing on ${output}.` : ""} Press Ctrl+1 for yes, Ctrl+2 for no. Press Ctrl+3 to play it again.`,
  done: (seconds: number): string =>
    `Your devices are ready. Continuing in ${seconds} seconds. Press Ctrl+Enter to continue now, or Ctrl+3 to stop the timer.`,
  timerStopped: "Timer stopped. Press Ctrl+Enter when you are ready.",
  /** Get ready for the speaker test: said when the step opens and with Ctrl+5. */
  micPrepare:
    "Next is the speaker test. After the tone, say your full name into the microphone. Your speakers will then play it back. Press Ctrl+Enter when you are ready. Press Ctrl+5 to hear this again.",
  /** Said as the recording plays back. */
  playbackQuestion: (output?: string): string =>
    `Your speakers are playing your recording${output ? ` on ${output}` : ""}. If you hear it, press Ctrl+1. If not, press Ctrl+2. Press Ctrl+3 to play it again.`,
  noVoice:
    "We didn't pick up your voice. Check that the microphone is not muted, or press Ctrl+4 to change microphone. Press Ctrl+Enter to record again, or Ctrl+3 to test your speakers with a tone only.",
  /** Said before the tone when the microphone did not work. */
  toneFallback: "We could not hear you through the microphone, so your speakers are now tested with a tone.",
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
    progressLabel: "Device check progress",
    locked: "locked",
    stepProblem: "problem",
    stepDone: "done",
    hints: {
      label: "Keyboard shortcuts",
      repeatGuide: "Repeat guide",
      repeatMessage: "Repeat message",
      switchCamera: "Change camera",
      switchOutput: "Change output",
      stopTimer: "Stop timer",
      heard: "I hear it",
      notHeard: "I don’t hear it",
      playAgain: "Play sound again",
      repeatQuestion: "Repeat question",
      switchMic: "Change microphone",
      recordAgain: "Record again",
      toneOnly: "Tone only",
    },
    intro: {
      title: "Check your camera and speakers",
      lead: "Camera first, then sound. It takes about a minute.",
      heading: "Put on your headphones now.",
      start: "Start check",
    },
    camera: {
      title: "Is your face in the frame?",
      lead: "Sit facing the screen, alone in the frame. The camera checks this for you.",
      checking: "Checking camera, please wait.",
      inFrame: "You are in the frame.",
      current: "Camera:",
      change: "Change camera",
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
      title: "Did you hear the test sound?",
      lead: "Listen through your headphones.",
      outputLabel: "Output",
      playing: (output: string) => `Playing on ${output}`,
      play: "Play again",
      notYours: "Not your headphones?",
      change: "Change output",
      yes: "Yes, I hear it",
      no: "No",
      band: "Pressing No tries the next output.",
    },
    mic: {
      title: "Microphone and speaker check",
      lead: "You speak, we record it, then your speakers play it back.",
      stagesLabel: "Speaker test stages",
      stages: ["Get ready", "Speak", "Listen"],
      stepsLabel: "What happens next",
      steps: [
        { title: "You hear a short tone.", detail: "Recording starts after it. Spoken instructions pause until it ends." },
        { title: "After the tone, say your full name.", detail: "You have 5 seconds. A second tone marks the end." },
        { title: "Your speakers play it back.", detail: "If you hear your voice, press Ctrl+1. If not, press Ctrl+2." },
      ],
      current: "Microphone:",
      change: "Change microphone",
      start: "Start speaker test",
      recording: "Recording. Say your full name now.",
      secondsLeft: (seconds: number) => `${seconds} ${seconds === 1 ? "second" : "seconds"} left`,
      levelHeard: "We can hear you.",
      levelQuiet: "Speak a little louder.",
      recordingNote: "A short tone marks the start and the end.",
      recordingAction: "Recording…",
      playbackTitle: "Did you hear your voice?",
      playing: (output: string) => `Your speakers are playing your recording on ${output}`,
      playAgain: "Play again",
      yes: "Yes, I heard it",
      no: "No, I didn't",
      playbackBand: "If you choose No, a test tone checks your speakers on their own.",
      noVoiceTitle: "We didn't pick up your voice",
      noVoiceBody: "Check that the microphone is not muted, or pick another one. Then record again.",
      recordAgain: "Record again",
      toneOnly: "Test speakers with a tone only",
      noVoiceBand: "After two tries without your voice, the tone-only test starts by itself.",
      toneFallback: "Your microphone did not pick up your voice, so we are checking your speakers on their own with a test tone.",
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
      lead: "Next, the exam rules.",
      resultsLabel: "Device check results",
      camera: "Camera",
      cameraResult: "Working",
      cameraSkippedResult: "No camera. You answer with the keyboard, and the session is flagged for review.",
      speakers: "Speakers",
      speakersResult: "Working",
      microphone: "Microphone",
      microphoneResult: "Working",
      microphoneFlagged: "Not working. You can still take the exam with the keyboard and gestures. Tell your lecturer.",
      input: "Answer with",
      inputGesture: "Hand gestures or keyboard.",
      inputKeyboard: "Keyboard. Hand gestures are not available.",
      inputGesturesOff: "Keyboard. Your university has turned hand gestures off.",
      band: (seconds: number) =>
        `Continuing in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`,
      stopped: "Timer stopped.",
      stopTimer: "Stop timer",
      goNow: "Continue",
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
