/**
 * Desktop-owned copy: every screen, spoken message and notice this repo writes itself.
 *
 * Copy shared with the web app lives in `src/renderer/shared/strings/en.ts`, synced from learnable-web (never edit
 * it here). Renderer code imports both through `@/strings`; the main process imports this file directly. English
 * only, per SRS §5.2 ("All documents, screens and messages are in English").
 *
 * Only types from `@shared/domain` and `@shared/contracts` may be imported here, so the main process can use it too.
 */
import type { Capability, ScheduleRefusal } from "@shared/contracts/preflight";
import type { BlockedKind } from "@shared/contracts/resources";
import type { AudioErrorReason, CameraErrorReason } from "@shared/domain/devices";
import type { GestureSetup } from "@shared/domain/gestures";
import type { CameraUnavailablePolicy } from "@shared/domain/recording";
import type { StartRefusal } from "@shared/domain/start-refusal";
import type { SubmissionError } from "@shared/domain/attempt";

// ── Test-day flow (TD-01 → TD-05) ──────────────────────────────────────────────────────────────────────────────────
// Source: Test-Day Screen-Flow Spec v2 (style B); MSG codes per spec §6 / SRS §5.3.

const pageTitle = (screen: string) => `${screen} — LearnAble`;

/** The consent notices in one line each, for the consent screen's lead (the full lists follow it on screen). */
const consentActivitySummary =
  "keeps a record of what happens on this computer: when you change answers (not what you type), when you leave the exam window, shortcuts and copy or paste, and network or camera loss";
const consentWhoSummary = "Only the lecturers invigilating this exam and examiners can see it.";

export const testDay = {
  retryEntryStatus: "Retry entry status",
  refreshSchedules: "Refresh schedules",
  signOutFailed: "Unable to clear secure sign-in storage. Please try signing out again.",
  steps: {
    signIn: "Sign in",
    confirmExam: "Confirm exam",
    checkIn: "Check-in",
    devices: "Check devices",
    start: "Exam entry",
  },
  stepsLabel: "Exam steps",
  stepDone: "done",
  stepOf: (step: number, total: number) => `Step ${step} of ${total}:`,

  identity: {
    label: "Your details",
    connected: "Connected",
    candidate: (name: string, id: string) => `${name} · ${id}`,
    cameraOn: "Camera on",
    noCamera: "No camera – keyboard input",
  },

  footer: {
    repeat: "Repeat",
    repeatKeys: "Ctrl + 5",
    repeatSpoken: "Press Ctrl + 5 to hear this screen again.",
    label: "Screen actions",
    primaryKeys: "Ctrl + Enter",
  },

  common: {
    errorPrefix: "Error:",
    /** Names the opening paragraph of a screen, read on entering it. */
    introLabel: "About this step",
    /** Names a status banner by what kind of message it is. */
    bannerLabel: { info: "Status", success: "Done", warning: "Attention", danger: "Problem" },
    loading: "Loading your exams…",
    entryUnavailable: "Your exam is selected. Exam entry is currently unavailable.",
    loadError:
      "Your exams could not be loaded. Check the connection and try again.",
    retry: "Try again",
    logOut: "Log out",
    room: "Room",
    seat: "Seat",
    notAssigned: "Not assigned",
    shift: "Shift",
    date: "Date",
    duration: "Duration",
    minutes: (n: number) => `${n} minutes`,
    today: (date: string) => `Today, ${date}`,
    preferencesDefaults:
      "Your saved accessibility preferences could not be loaded, so standard settings are in use. You can change them with the Accessibility button.",
  },

  signIn: {
    pageTitle: pageTitle("Sign in"),
    title: "Sign in",
    lead: "To start your exam, enter your student code and password, then press Sign in.",
    next: "Next you will confirm your exam, get checked in by the lecturer, check your camera and speakers, and start.",
    studentCode: "Student code",
    password: "Password",
    showPassword: "Show password",
    formLabel: "Sign-in form",
    introLabel: "About signing in",
    action: "Sign in",
    signingIn: "Signing in…",
    status: "Enter your student code and password to continue.",
    statusAfterError: "Type your password again to continue.",
    passwordAgain: "Type your password again. Your student code was kept.",
    errRequired: (field: string) => `The ${field} field is required.`, // MSG01
    errInvalid: "Incorrect student code or password. Please try again.", // MSG03
    errStudent: "This desktop exam flow requires a student account.",
    errStorage: "Your sign-in could not be saved securely. Please try again.",
    errResponse: "The server returned an invalid sign-in response. Please try again or contact support.",
    errValidation: "Check your student code and password, then try again.",
    errServer: "Sign-in is temporarily unavailable. Please try again.",
    errPasswordChange:
      "Your account needs a new password before you can sit an exam. Sign in again with your current password and you will be asked to choose a new one.",
    passwordChanged:
      "Your password was changed. Sign in again with your new password.",
    errChangeExpired:
      "Your sign-in ended before the password was changed, so it was not changed. Sign in again with your current password to try again.",
    errSignInEnded:
      "Your sign-in has ended. Please sign in again to continue.",
    errDeactivated:
      "Your account has been deactivated. Please contact the administrator.", // MSG04
    errNetwork:
      "The server could not be reached. Check the connection and try again.",
  },

  changePassword: {
    pageTitle: pageTitle("Change password"),
    title: "Change your password",
    formLabel: "Change password form",
    lead: "Your account needs a new password before you can sit an exam. Enter the password you just signed in with, then choose a new password and type it twice.",
    current: "Current password",
    next: "New password",
    confirm: "Confirm new password",
    action: "Change password",
    changing: "Changing password…",
    back: "Back to sign in",
    status: "Enter your current password and a new password to continue.",
    statusAfterError: "Your password was not changed. Type the passwords again.",
    errRequired: (field: string) => `The ${field} field is required.`,
    errMismatch: "The new password and its confirmation are different. Type the same new password in both fields.",
    errCurrent: "The current password is incorrect. Type the password you just signed in with.",
    errRejected: (reason: string) => `The new password was not accepted. ${reason}`,
    errRejectedUnexplained: "The new password was not accepted. Choose a different password and try again.",
    errRefused: "The exam service refused to change this account's password. Contact your administrator or exam support.",
    errNetwork: "The server could not be reached, so your password was not changed. Check the connection and try again.",
    errServer: "Changing the password is temporarily unavailable, so it was not changed. Please try again.",
  },

  confirm: {
    availabilityError: "Unable to check exam availability",
    availabilityIncomplete: "Some exam availability checks failed. Retry to check again.",
    retryAvailability: "Retry",
    waitingCheckIn: "Waiting for check-in",
    absent: "Recorded as absent",
    blocked: "Entry blocked",
    waitingOpen: "Waiting for opening",
    resume: "Resume exam",
    pageTitle: pageTitle("Confirm exam"),
    titleOne: "Is this your exam?",
    leadOne:
      "Check the subject, room and seat. If they are right, press Confirm exam.",
    titleSeveral: "Choose your exam",
    leadSeveral:
      "You have more than one exam now. Choose the one you are sitting, check the room and seat, then press Confirm exam.",
    legend: "Your exams now",
    action: "Confirm exam",
    confirming: "Confirming…",
    statusOne: "You have one exam now.",
    availabilityUpdated: "Exam availability updated.",
    statusSeveral: "Use the arrow keys to choose.",
    notYours:
      "Not your exam, room or seat? Tell the lecturer before you continue.",
    availableNow: "Available now",
    scheduled: "Scheduled",
    opensAt: (time: string) => `Opens for check-in at ${time}`,
    finished: "Finished",
    /** Parts discovery could not fill arrive as "" and are left out. */
    examTitle: (examName: string, subjectName: string) =>
      [examName, subjectName].filter(Boolean).join(" · "),
    when: (date: string, start: string, end: string, minutes: number | null) =>
      [date, `${start} » ${end}`, minutes === null ? "" : `${minutes} minutes`].filter(Boolean).join(" · "),
    speakOne: (
      subject: string,
      exam: string,
      start: string,
      end: string,
      room: string,
      seat: string,
    ) =>
      `Is this your exam? ${[subject, exam].filter(Boolean).join(" ")}, today, ${start} to ${end}, room ${room}, seat ${seat}. Press Ctrl+Enter to confirm.`,
    speakSeveral:
      "Choose your exam. Use the arrow keys to choose, then press Ctrl+Enter to confirm.",
    option: (
      subject: string,
      exam: string,
      start: string,
      end: string,
      room: string,
      seat: string,
    ) => `${[exam, subject].filter(Boolean).join(", ")}, ${start} to ${end}, room ${room}, seat ${seat}`,
  },

  noExam: {
    title: "No exam available right now",
    lead: "If you should be sitting an exam in this room now, ask the lecturer. They will contact the examiner.",
    next: (exam: string, date: string, time: string) =>
      `Your next exam: ${exam}, ${date} at ${time}.`,
    noMore: "No currently eligible exams were found.",
    status: "Nothing to sit now.",
  },

  checkIn: {
    pageTitle: pageTitle("Wait for check-in"),
    title: "Wait for check-in",
    absentTitle: "You are recorded as absent",
    blockedTitle: "You cannot enter the exam yet",
    lead: "The lecturer will come to your seat and check you in. You don't need to do anything: the app moves on by itself.",
    blockedLead: "Please contact the invigilator in your room. If they change it, the app will move you on automatically.",
    msg11:
      "You are not checked in yet. Please wait for the lecturer to check you in.", // MSG11
    msg12: "You are checked in. Next, check your camera and speakers.", // MSG12 (đổi)
    action: "Waiting for check-in",
    blockedAction: "Entry blocked",
    chooseAnother: "Choose another exam",
  },

  devices: {
    pageTitle: pageTitle("Check devices"),
    title: "Check your camera and speakers",
    /** Said once, on the first step only. */
    lead: (time: string) =>
      `The exam starts at ${time}. Finish these checks before then.`,
    leadLate: (end: string) =>
      `The exam is open. Time spent here is not counted, but the shift still ends at ${end}.`,
    actions: {
      intro: "Start check",
      camera: "Checking camera…",
      cameraOk: "Continue",
      cameraError: "Try again",
      micPrepare: "Start speaker test",
      recording: "Recording…",
      playback: "Yes, I heard it",
      noVoice: "Record again",
      audio: "Yes, I hear it",
      audioError: "Test again",
      done: "Continue",
    },
  },

  start: {
    pageTitle: pageTitle("Waiting for your exam"),
    // Names no one: the examiner opens a shared or sealed exam's whole shift, a room's chief invigilator opens any
    // other, and the entry status does not say which.
    titleWaiting: "Waiting for your exam to open",
    titleOpening: "Opening your exam…",
    titleError: "Unable to confirm your exam session",
    titleReview: "Review the exam rules",
    /** Admission waits for the rules review; nothing went wrong. */
    review:
      "Read the exam rules below. This computer is checked for you. Then press Enter exam.",
    reviewAction: "Enter exam",
    titleInvigilator: "Please see the invigilator",
    titleExamProblem: "There is a problem with this exam",
    retryRefused: "Try again",
    /** Shown in place of a retry when trying again cannot change the refusal. */
    seeInvigilator: "See the invigilator",
    waiting: "Waiting for lecturer",
    retry: "Retry connection",
    scheduledStart: "Scheduled start",
    scheduledEnd: "Scheduled end",
    lead: (exam: string) =>
      `${exam}. You will enter automatically when the exam opens.`,
    /** Once entry stopped (an error, a refusal or the rules review), nothing happens automatically. */
    leadStopped: (exam: string) => `${exam}.`,
    msg29: "Your devices are ready. Please wait for your exam to be opened.",
    msg30: "The exam is open. Opening your exam automatically…",
    msg13: (minutes: number) =>
      `The exam has started. You have ${minutes} minutes.`, // MSG13 (đổi)
    examOpen: "Exam",
    open: "Open",
    shiftEnds: (time: string) => `Shift ends ${time}`,
    timeYouHave: "Time you will have",
    timeOf: (total: number, end: string) => `of ${total} · ends ${end}`,
    questions: "Questions",
    shownWhenOpen: "Shown when open",
    input: "Input",
    inputGestures: "Gestures + keyboard",
    inputKeyboard: "Keyboard only",
    keysTitle: "Keys in the exam",
    keys: [
      { keys: "Ctrl + 1–4", label: "Choose A–D" },
      { keys: "Ctrl + ← / →", label: "Previous / next" },
      { keys: "Ctrl + 5", label: "Repeat" },
      { keys: "Ctrl + Enter", label: "Confirm answer" },
      { keys: "Ctrl + Shift + Enter", label: "Hand in" },
    ],
    starting: "Opening your exam…",
    errStart:
      "Your exam could not be confirmed. The exam service may be unreachable. Check the connection and retry. An existing session will be recovered before another start is requested.",
    /** One plain-language message per start refusal the exam service gives. */
    refused: {
      EXAM_NOT_OPEN:
        "The exam has not been opened yet. Please wait here. You will enter automatically when it opens.",
      ACTIVITY_CONSENT_REQUIRED:
        "The exam service needs you to accept the exam activity record before the exam can start.",
      RECORDING_CONSENT_REQUIRED:
        "Your agreement to the camera recording is on file, but the exam service still would not start the exam. Please see the invigilator, then try again.",
      CHECK_IN_REQUIRED:
        "You are not checked in at an available seat. Please see the invigilator to be checked in, then try again.",
      CAMERA_REQUIRED_UNAVAILABLE:
        "This exam needs a seat with a camera, and your seat has none. Please see the invigilator to be moved to a seat with a camera, then try again.",
      ENTRY_WINDOW_CLOSED:
        "The time allowed to start this exam has passed. Please see the invigilator.",
      EXAM_UNAVAILABLE:
        "This exam is not available for your enrollment. Please see the invigilator.",
      PAPER_UNAVAILABLE:
        "This exam cannot start because it has no paper ready. This is a problem with the exam, not with you or this computer. Please report it to the invigilator.",
      TIMING_CONFIGURATION_CONFLICT:
        "This exam cannot start because its time limit does not fit in the rest of the shift. This is a problem with the exam set-up, not with you or this computer. Please report it to the invigilator.",
      INVALID_RECORDING_POLICY:
        "This exam cannot start because its camera recording settings are invalid. This is a problem with the exam set-up, not with you or this computer. Please report it to the invigilator.",
    } satisfies Record<StartRefusal, string>,
    errNotStartable: "The exam is not open yet. Please wait.",
  },

  gestureUpdate: {
    pageTitle: pageTitle("Update hand gesture settings"),
    title: "Update hand gesture settings",
    leadChanged: "Your university changed the hand gesture settings. Update them on this computer before you continue.",
    leadFirst: "This computer does not have your university's hand gesture settings yet. Update them before you continue.",
    summaryTitle: "The new settings",
    version: (version: number) => `Version ${version}`,
    off: "Hand gestures are turned off. You will use the keyboard.",
    on: "Hand gestures are turned on. The keyboard always works too.",
    none: "No gestures are set.",
    status: "Press Ctrl+Enter to update.",
    action: "Update",
  },

  consent: {
    pageTitle: pageTitle("What this exam records"),
    title: "What this exam records",
    /**
     * The heading reads this on arrival, so it sums up the sections below for a student who hears the screen rather
     * than looks over it: what is recorded, who sees it, and where the details are.
     */
    lead: {
      both: `During this exam the app records your camera and ${consentActivitySummary}. ${consentWhoSummary} The sections below give the details and how long each is kept. Read them, then press I agree.`,
      activity: `During this exam the app ${consentActivitySummary}. ${consentWhoSummary} The sections below give the details and how long it is kept. Read them, then press I agree.`,
      recording: `This exam records your camera for the whole time the exam is open. ${consentWhoSummary} The sections below say how long it is kept and what happens if the camera stops. Read them, then press I agree.`,
    },
    activityTitle: "Activity on this computer",
    activity: [
      "When the exam app starts, recovers and closes",
      "Which question you open and when your answers change (when, not what you typed)",
      "When the exam window loses focus, is minimised or leaves full screen",
      "Keyboard shortcuts, and attempts to copy, cut or paste",
      "When another application comes to the front, and when monitored applications start or stop",
      "When the network or the camera is lost and comes back",
    ],
    recordingTitle: "Your camera",
    recording: "Your camera, for the whole time the exam is open. Nothing is recorded before the exam starts.",
    camera: {
      Block: "If the camera stops working, the exam is paused until it works again.",
      AllowWithFlag: "If the camera stops working, you can continue, and the invigilator is told.",
      Allow: "If the camera stops working, you can continue.",
    } satisfies Record<CameraUnavailablePolicy, string>,
    kept: (days: number) => `Kept for ${days} ${days === 1 ? "day" : "days"} after the exam shift ends.`,
    whoTitle: "Who can see it",
    who: "The lecturers assigned to invigilate this exam, and examiners.",
    decline: "If you do not agree, do not press I agree. Tell the invigilator; the exam cannot start without it.",
    loading: "Checking what this exam records…",
    status: "Read what is recorded, then press Ctrl+Enter to agree.",
    changed: "The camera recording notice was updated. Read it again, then press Ctrl+Enter to agree.",
    accepting: "Saving your agreement…",
    agree: "I agree",
    checking: "Checking…",
    saving: "Saving…",
    retry: "Try again",
    errLoad: "What this exam records could not be loaded. Check the connection and try again.",
    errAccept: "Your agreement could not be saved. Check the connection and try again.",
    /** Refusals where trying again will not help without a person. */
    errBlocked: {
      ACTIVITY_NOT_FOUND: "No enrollment was found for you in this exam. Please see the invigilator.",
      ACTIVITY_FORBIDDEN: "Your account cannot accept the activity record for this exam. Please see the invigilator.",
      ACTIVITY_NOT_ALLOWED: "The activity record cannot be accepted for this exam right now. Please see the invigilator.",
      ACTIVITY_CONSENT_LOCKED: "Your exam has already started, so the activity record can no longer be changed. Please see the invigilator.",
      RECORDING_NOT_FOUND: "No enrollment was found for you in this exam. Please see the invigilator.",
      RECORDING_FORBIDDEN: "Your account cannot accept the camera recording for this exam. Please see the invigilator.",
      RECORDING_NOT_ALLOWED: "The camera recording cannot be accepted for this exam right now. Please see the invigilator.",
      CONSENT_LOCKED: "Your exam has already started, so the camera recording agreement can no longer be changed. Please see the invigilator.",
    } as Record<string, string>,
  },

  ended: {
    pageTitle: pageTitle("Exam ended"),
    title: {
      shiftEnded: "This exam has ended",
      cancelled: "This exam was cancelled",
      submitted: "Your exam is finished",
      checkedOut: "You have checked out of the exam",
      unavailable: "This exam is unavailable",
    },
    lead: "Please contact the lecturer in your room.",
    status: "Nothing more to do here.",
  },
} as const;

// ── Device check (FR-37) ───────────────────────────────────────────────────────────────────────────────────────────
// Two groups: TTS/aria-live messages (spec §8) as flat keys used by the hook, and `ui`, the on-screen text from
// docs/wireframes.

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

/** Device-check intro pieces: shown on the intro step and spoken together as `deviceCheck.intro`. */
const deviceIntro = {
  lead: "Camera first, then sound. It takes about a minute.",
  heading: "Put on your headphones now.",
  keys: "Press Ctrl+Enter to start. Press Ctrl+5 to hear this again.",
};

export const deviceCheck = {
  pageTitle: "Device check — LearnAble",
  waitingPageTitle: "Exam waiting — LearnAble",

  // ── Lời đọc theo từng màn (spec §8) ──────────────────────────────────────
  intro: `${deviceIntro.lead} ${deviceIntro.heading} ${deviceIntro.keys}`,
  /** The part of `intro` not shown on screen. */
  introKeys: deviceIntro.keys,
  checkingCamera: "Checking camera, please wait.",
  cameraOk: "You are in the frame. Press Ctrl+Enter to continue.",
  /** Spoken when the speaker step opens and every 15 s without an answer; names the output being tested. */
  audioQuestion: (output?: string): string =>
    `Did you hear the test sound?${output ? ` It played on ${output}.` : ""} Press Ctrl+1 for yes, Ctrl+2 for no. Press Ctrl+3 to play it again.`,
  done: "Your devices are ready. Press Ctrl+Enter to continue.",
  /** Get ready for the speaker test: said when the step opens and with Ctrl+5. */
  micPrepare:
    "Next is the speaker test. After the tone, say your full name into the microphone. Your speakers will then play it back. Press Ctrl+Enter when you are ready. Press Ctrl+5 to hear this again.",
  /** Said as the recording plays back. */
  playbackQuestion: (output?: string): string =>
    `Your speakers played your recording${output ? ` on ${output}` : ""}. If you heard it, press Ctrl+1. If not, press Ctrl+2. Press Ctrl+3 to play it again.`,
  noVoice:
    "We didn't pick up your voice. Check that the microphone is not muted, or press Ctrl+4 to change microphone. Press Ctrl+Enter to record again, or Ctrl+3 to test your speakers with a tone only.",
  /** Said with the speaker question when the microphone did not work. */
  toneFallback: "We could not hear you through the microphone, so your speakers were tested with a sound instead.",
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
      lead: deviceIntro.lead,
      heading: deviceIntro.heading,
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
    status: "You are checked in. The exam will start when it is opened.",
    repeat: "Repeat status",
  },
} as const;

// ── Exam player ────────────────────────────────────────────────────────────────────────────────────────────────────

export const examPlayer = {
  /** The gesture switch: one name, visible and spoken, with a pressed state while gestures are on. */
  gestureToggle: "Gesture input",
  /** The recorded-audio controls above a question. */
  audioGroup: "Question audio",
  playQuestionAudio: "Play question audio (Ctrl+5)",
  playOptionAudio: (letter: string) => `Play option ${letter}`,
  stopAudio: "Stop audio",
  audioLoading: "Loading audio…",
  audioUnavailable: "Audio for this item is not available. The text on screen is the same.",
  singleChoice: "Multiple choice",
  multipleResponse: "Multiple response",
  coding: "Coding (C)",
  essay: "Essay",
  plantUml: "PlantUML",
  /** Added to an Essay question's text, so the limit is read with the question. */
  essayWordLimit: (maxWords: number) => `Word limit: ${maxWords.toLocaleString("en-US")} words.`,
  /** Added to a PlantUML question's text: what to type, since the field's own label is the essay one. */
  plantUmlHint: "Write your PlantUML code in the field below. It is not drawn.",
  /** The essay count line; the limit is advisory and going over it never blocks typing. */
  essayWords: (words: number, maxWords: number | null) => {
    const count = `${words.toLocaleString("en-US")} ${words === 1 ? "word" : "words"}`;
    if (maxWords === null) return count;
    return words > maxWords
      ? `${count}, ${(words - maxWords).toLocaleString("en-US")} over the ${maxWords.toLocaleString("en-US")}-word limit`
      : `${words.toLocaleString("en-US")} of ${maxWords.toLocaleString("en-US")} words`;
  },
  essayLines: (lines: number) => `${lines.toLocaleString("en-US")} ${lines === 1 ? "line" : "lines"}`,
  /** Said once, politely, when the count goes over the limit, and once when it comes back under. */
  essayOverLimit: (maxWords: number) => `Over the ${maxWords.toLocaleString("en-US")}-word limit. You can keep writing.`,
  essayWithinLimit: (maxWords: number) => `Back within the ${maxWords.toLocaleString("en-US")}-word limit.`,
  /** Said assertively when text beyond the exam service's limit is refused. */
  essayTooLong: (maxCharacters: number) =>
    `The answer has reached the ${maxCharacters.toLocaleString("en-US")}-character limit. Text beyond it was not added.`,
  /** Section labels in a Coding question's statement. */
  codingInput: "Input",
  codingOutput: "Output",
  codingConstraints: "Constraints",
  codingLimits: (cpuSeconds: number, memoryKb: number) =>
    `Limits: ${cpuSeconds} ${cpuSeconds === 1 ? "second" : "seconds"} of CPU time, ${Math.round(memoryKb / 1024)} MB of memory.`,
  /** Spoken after each change to a multiple-response selection. */
  selectedCount: (count: number) => count === 0 ? "No options selected" : count === 1 ? "1 option selected" : `${count} options selected`,
  invalidQuestions: "The exam contains invalid or unsupported questions. Reload the exam or ask your examiner for help.",
  invalidAnswer: "A saved answer does not match this exam's options. Your saved work has been retained. Ask your examiner for help.",
  cannotClear: "Clearing an answer is not supported by this exam yet. Your saved answer has been retained.",
  /** Read with the contents heading when the live exam opens. */
  entryTimeRemaining: (minutes: number) => `Time remaining: about ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
  /** Said once, politely, when answers can no longer reach the service and no lockdown banner already says so. */
  offlineNotice: "The exam service cannot be reached. You can keep answering. Your answers are saved on this device and will be sent when the service is reachable.",
  /** Said once when saving resumes after an outage that only this screen reported. */
  backOnline: "The connection is back. Your answers are being sent.",
  /** The live attempt could not be read, or is not this attempt. */
  attemptLoadFailed: "Unable to load a valid exam attempt. Editing remains blocked. Recover the same attempt; its original deadline remains in effect.",
  retryLoad: "Try again",
  attemptLoading: "Loading exam attempt…",
  /** A closed attempt: submitted (and, under lockdown, its receipt still being checked), cancelled, or unanswerable. */
  checkingSubmission: "Checking submission. Editing is closed.",
  attemptSubmitted: "Attempt submitted. Editing is closed.",
  attemptCancelled: "Attempt cancelled. Editing is closed.",
  unsupportedPaper: (questionTypes: readonly string[]) =>
    `Unsupported paper: ${questionTypes.join(", ")}. Editing is blocked. Contact your examiner. Your attempt and original deadline remain in effect.`,
  /** Why a submission stopped, keyed by the submission's error code. */
  submissionErrors: {
    pending: "Submission is pending. Recover the same request and receipt.",
    "storage-unrecoverable": "Unable to recover submission storage. Saved work is retained. Retry storage recovery.",
    "accepted-receipt-not-saved": "The server accepted submission, but the receipt could not be saved locally. Retry receipt recovery.",
    "finalized-receipt-not-saved": "The attempt is finalized, but its receipt could not be saved locally. Retry receipt recovery.",
    "recovery-not-recorded": "Unable to record receipt recovery. Editing remains closed. Retry storage.",
    "answers-need-recovery": "Answers need recovery before submission. Pending selections are retained.",
    "submission-not-recorded": "Unable to record submission on this device. No submission was sent. Retry storage.",
    "sign-in-required": "Sign in again to recover submission. Saved work is retained.",
    unconfirmed: "Submission is unconfirmed. Editing remains closed. Recover the same request and receipt.",
  } satisfies Record<SubmissionError, string>,
  /** Problems that stop the student answering, shown as a dialog that says what to do next. */
  problems: {
    submit: "Submit attempt",
    storage: {
      title: "Answers could not be stored",
      message: "Local answer storage failed. Existing answers are retained. Retry storage before continuing.",
      action: "Retry storage",
    },
    finalized: {
      title: "This attempt is closed",
      message: "The server has finalized this attempt. Editing is closed. Pending answers are retained; receipt recovery is required.",
    },
    conflict: {
      title: "Your answer changed on the server",
      message: "The server has a newer answer revision. Your local selection is retained. Confirm before saving it over the recovered server answer, or contact your examiner.",
      action: "Save my retained selection",
    },
    recovery: {
      title: "Answers need recovering",
      message: "Answer recovery required. Pending answers are retained. Recover answers to check the server before retrying, or contact your examiner.",
      action: "Recover answers",
    },
    submission: {
      title: "Submission problem",
      message: "Your submission could not be confirmed. Your answers are retained.",
      action: "Recover submission",
    },
    timeUp: { title: "Time is up", message: "The exam deadline has passed. Editing is closed. Pending answers are retained." },
    submitting: { title: "Submitting your exam", message: "Checking submission. Editing remains closed." },
  },
  /** The ordinary save state, shown quietly in the top bar. */
  saveStatus: {
    checking: "Checking saved answers…",
    loading: "Loading saved answers…",
    offline: "Offline. Answers are kept on this device.",
    saving: "Saving answers…",
    saved: "Answers saved",
  },
  /** Said when the compiler failed without a located error or any words of its own. */
  compileFailed: "The program did not compile.",
  /** The attempt details above the live exam. */
  attemptLabel: "Attempt",
  deadlineLabel: "Deadline",
  submitDialog: {
    title: "Submit this attempt?",
    description: "Submission closes editing. Pending final answers will be sent with the same durable request until the server confirms their outcome.",
    continue: "Continue exam",
    confirm: "Confirm submission",
  },
  receipt: {
    label: "Submission receipt",
    confirmed: "Submission confirmed. Editing is closed.",
    storageFailed: "Local answer storage failed. Retry storage to retain your unapplied selections.",
    retryStorage: "Retry storage",
    pendingRetained: "Pending local selections are retained separately and are not confirmed as accepted.",
    receiptId: "Receipt",
    submittedAt: "Submitted at",
    /** What happened to an answer that was still pending at submission. */
    outcome: (position: number | undefined, outcome: "NotApplied" | "AlreadyAccepted" | "Accepted") =>
      `Question ${position ?? ""}: ${outcome === "NotApplied"
        ? "Not applied. Your local answer is retained. Contact your examiner."
        : outcome === "AlreadyAccepted" ? "Already accepted by the server." : "Accepted by the server."}`,
  },
  /** A schedule's receipt is not signed; its authority is the app's own authenticated read, so no copy claims a signature. */
  verification: {
    label: "Protected submission",
    verified: "Submission receipt verified. Exam restrictions released.",
    checking: "Verifying submission receipt…",
    failed: "Submission receipt could not be verified for this lockdown. You can retry verification or use emergency recovery.",
    retry: "Retry verification",
  },
} as const;

// ── Accessibility panel ────────────────────────────────────────────────────────────────────────────────────────────

export const accessibilityPanel = {
  open: "Accessibility",
  openKeys: "Ctrl + 6",
  title: "Accessibility",
  description: "Changes apply right away and are kept on this computer.",
  textSize: "Text size",
  scale: (n: number) => (n === 100 ? "100% (default)" : `${n}%`),
  readAloud: "Read aloud",
  readAloudHint:
    "Speaks screen messages with the computer voice. Leave this off if you use NVDA or Narrator, or you will hear everything twice.",
  dark: "Dark theme",
  zoom: "Zoom",
  zoomLevel: (n: number) => (n === 100 ? "100% (default)" : `${n}%`),
  speechRate: "Reading speed",
  speechRateValue: (rate: number) => (rate === 1 ? "Normal speed (default)" : `${rate} times normal speed`),
  /** Short form shown on the speed chip; `speechRateValue` is what a screen reader hears. */
  speechRateShort: (rate: number) => (rate === 1 ? "1× (default)" : `${rate}×`),
  /** Heading of the size, zoom and theme group. */
  display: "Display",
};

// ── Read aloud ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** The words Read aloud adds to an element's name, as a screen reader would say them. */
export const readAloud = {
  roles: {
    button: "Button",
    link: "Link",
    tab: "Tab",
    checkbox: "Checkbox",
    switch: "Switch",
    editText: "Edit text",
    password: "Password field",
    comboBox: "Combo box",
  },
  heading: (level: string) => `Heading level ${level}`,
  pressed: "Pressed",
  notPressed: "Not pressed",
  required: "Required",
  invalid: "Invalid entry",
  unavailable: "Unavailable",
  /** `keys` is already spaced for speech: "Ctrl + Enter". */
  shortcut: (keys: string) => `Shortcut ${keys}`,
  selected: "Selected",
  notSelected: "Not selected",
  /** A switch's state, as NVDA says it. */
  on: "On",
  off: "Off",
  currentStep: "Current step",
};

// ── Boot ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Shown when secure sign-in storage cannot be opened at start-up. */
export const boot = {
  title: "Unable to initialize secure sign-in",
  storageFailed: "Secure storage could not be opened. Retry or clear the saved sign-in to sign in again.",
  clearFailed: "Unable to clear the saved sign-in. Please try again.",
  retry: "Retry",
  clear: "Clear saved sign-in",
};

// ── Exam rules and computer check (preflight) ──────────────────────────────────────────────────────────────────────
// For screen-reader users: short sentences, one fact per list item, the action named the way its button is named,
// and nothing internal (identifiers, versions, profiles, navigation rules).

export const preflight = {
  refusals: {
    ineligible: "You cannot enter this exam now. Ask the invigilator.",
    "not-found": "You are not enrolled in this exam. Ask the invigilator.",
    unauthorized: "Your sign-in has ended. Sign in again.",
    unavailable: "The exam service could not be reached. Try again.",
  } satisfies Record<ScheduleRefusal, string>,
  /** What each check protects, in the student's words. */
  checkNames: {
    "input-restrictions": "Blocking shortcuts that switch apps",
    "vm-detection": "Virtual machine check",
    "forbidden-applications": "Blocked apps",
    "capture-exclusion": "Screenshot protection",
    "clipboard-clear": "Clearing the clipboard",
  } satisfies Record<Capability, string>,
  title: "Exam rules",
  rules: {
    clipboardKept: "Your clipboard is kept.",
    clipboardCleared: "Your clipboard is cleared when you enter. Copy anything you need first.",
    copyPasteArranged: "Copy and paste follow your approved arrangement.",
    copyPasteOff: "Copy and paste are off during the exam.",
    capture: "Windows screenshots and screen recording cannot capture the exam. Phone photos are not blocked.",
    doNotDisturb: "Turn on Windows Do Not Disturb to stop pop-ups from other apps.",
    closeApps: (apps: readonly string[]) => `Close these apps first: ${apps.join(", ")}.`,
    assistiveTools: (tools: readonly string[]) => `You may use: ${tools.join(", ")}.`,
    leaveEarly: "To leave the exam early, ask the invigilator.",
    demoExit: "Demo only: press Ctrl+Alt+Shift+F12 to leave at once. Unsaved answers may be lost. Leaving does not hand in the exam.",
  },
  computerCheck: "Computer check",
  checking: "Checking this computer…",
  passed: (passed: number, total: number) => `${passed} of ${total} checks passed.`,
  fixThese: "Fix these, then check again:",
  reducedIntro: "Not available on this computer. You can still enter:",
  checkAgain: "Check again",
  agree: "By entering, you agree to these rules.",
  enter: "Enter exam",
  previewCheckAgain: "Check again (preview)",
  checkFailed: "This computer could not be checked. Try again.",
  previewChecked: "Checked again. This preview does not start an exam.",
  noLongerPass: "Some checks no longer pass. Check this computer again.",
  expired: "This check has expired. Check this computer again.",
  /** The one-sentence outcome announced after a check. */
  cannotEnterYet: (blocking: number) =>
    `You cannot enter yet. ${blocking === 1 ? "1 check needs" : `${blocking} checks need`} attention.`,
  ready: "This computer is ready.",
  readyToEnter: "This computer is ready. Press Enter exam to start.",
  /** A check that did not pass, by name, with what to do. The service's own wording is kept only for found apps. */
  foundApps: (name: string, detail: string) => `${name}: ${detail}`,
  found: (name: string) => `${name}: found. Ask the invigilator.`,
  notChecked: (name: string) => `${name}: could not be checked.`,
  notWorking: (name: string) => `${name}: not working.`,
  signInFirst: "Sign in before protected admission.",
  policySignIn: "Sign in before policy review",
  returnToSignIn: "Return to sign in",
  invalidLink: "This exam schedule link is not valid. Return to your exam list and select the schedule again.",
  returnToPreparation: "Return to exam preparation",
};

// ── Protected exam session ─────────────────────────────────────────────────────────────────────────────────────────

export const examEntry = {
  blocked: "Answering is blocked until protected admission is verified. Existing attempt recovery keeps the original deadline.",
  recoveryHint: "Use emergency recovery if needed. A released demo requires an app restart and service reconciliation.",
};

/** Nothing is uploaded (ADR 0011): the security log stays on this computer, and the copy says so. */
const securityLogLocalOnly = " Events are recorded on this computer and have not been received by the exam service.";

/** Why answering is suspended and how the student recovers. There is no staff authorization (ADR 0009). */
export const suspension = {
  title: "Answering is suspended",
  reasons: {
    "forbidden-process-detected": "A forbidden application is running. Your answers are untouched; closing it alone does not resume the exam.",
    "process-inspection-unavailable": "Forbidden applications could not be checked, so answering is paused until the check works again.",
    "required-window-control-failed": "A required exam window control stopped working.",
    "required-input-control-failed": "The keyboard controls that restrict switching applications stopped working. Your answers are untouched. Answering resumes automatically once they work again; no staff action is needed for this reason alone.",
    "service-disconnected": "The exam service could not be reached for 30 seconds. Your answers are saved on this device. Answering resumes automatically once the service is verified again; no staff action is needed for this reason alone.",
    "deadline-expired": "The exam time has ended.",
    "submission-reconciliation": "The exam is already submitted and is being confirmed.",
    "sign-in-refused": "The exam service ended your sign-in. Sign in again below with the same account to continue; no staff action is needed for this reason alone.",
  } as Record<string, string>,
  genericReason: "A required exam condition changed.",
  reassurance: "Your answers are saved and the exam clock keeps running to the original deadline.",
  closeApps: (apps: readonly string[]) =>
    `Close ${apps.join(", ")} yourself. The exam app will not close it for you, and your other applications are left alone.`,
  staffCannotResume: "Staff cannot resume this session from here. Resolve the problem described above, then use emergency recovery or restart the app. Your saved answers and the original deadline are kept, and the app re-reads your attempt from the exam service before you can answer again.",
  loggingDegraded: (unrecorded: number) =>
    `Security logging on this computer is degraded: ${unrecorded} recent security event${unrecorded === 1 ? " was" : "s were"} not saved.${securityLogLocalOnly} Your answers are not affected.`,
  loggingTrimmed: (dropped: number) =>
    `Security logging is on.${securityLogLocalOnly} Older local events (${dropped}) were removed to respect the local size and age limits, so this computer's log is not a complete history.`,
  loggingOn: `Security logging is on.${securityLogLocalOnly} The local log is private to this computer, limited in size and age, and can be changed by an administrator.`,
  emergencyNote: "Emergency recovery ends restrictions but does not submit the exam. In a demo, Ctrl+Alt+Shift+F12 or the emergency button ends them at once.",
};

/** The re-sign-in prompt shown when the exam service refused to renew the sign-in during an attempt. */
export const signInAgain = {
  title: "Sign in again to continue",
  explain: "The exam service ended your sign-in, so answering is paused. Your answers are kept on this computer and will be sent once you sign in again. The exam clock keeps running to the original deadline. Sign in with the same account you used to start this exam; you stay in this exam.",
  identifier: "Student code",
  password: "Password",
  submit: "Sign in and continue",
  busy: "Signing in…",
  restored: "You are signed in again. Answering resumes and your kept answers are being sent.",
  error: (message: string) => `Error: ${message}`,
  otherAccount: "That is a different account. Sign in with the same account you used to start this exam.",
  passwordChange: "This account needs a new password before it can continue the exam. Ask your lecturer for help.",
  invalid: "Incorrect student code or password. Please try again.",
  notStudent: "This exam needs a student account. Sign in with the same account you used to start this exam.",
  notAccepted: "The exam service did not accept that sign-in. Please try again.",
  unavailable: "Your sign-in could not be checked. Check the connection and try again.",
};

/** Main's view of exam-service reachability, announced once per change. */
export const serviceConnectivity = {
  interrupted: "The connection to the exam service was interrupted. You can keep answering for a short time. Your answers are saved on this device and will be sent when the service is reachable.",
  disconnected: "Answering is paused because the exam service cannot be reached. Your answers are saved on this device and the exam clock keeps running. Answering resumes automatically once the service is verified. You do not need staff to resume.",
  restored: "The exam service connection was restored.",
} as const;

export const blockedResource = {
  label: "Blocked resource",
  kinds: {
    navigation: "A page that is not approved for this exam was blocked.",
    redirect: "A redirect to a page that is not approved was blocked.",
    popup: "A new window was blocked. Links do not open outside the exam.",
    download: "A download was blocked.",
    frame: "An embedded page that is not approved was blocked.",
    request: "A connection that is not approved for this exam was blocked.",
    "clipboard-copy": "Copying is not permitted in this exam.",
    "clipboard-cut": "Cutting is not permitted in this exam.",
    "clipboard-paste": "Pasting is not permitted in this exam.",
    print: "Printing and saving the page are not permitted in this exam.",
    "developer-tools": "Developer tools are not available in this exam.",
    "view-source": "Viewing page source is not available in this exam.",
    reload: "Reloading is not available during the exam, because it would end the protected session.",
    "context-menu": "The context menu is not available in this exam.",
    "alt-tab": "Switching applications with Alt+Tab is blocked during this exam.",
    "alt-esc": "Switching applications with Alt+Esc is blocked during this exam.",
    "ctrl-esc": "The Start menu shortcut (Ctrl+Esc) is blocked during this exam.",
    "windows-key": "The Windows key is blocked during this exam.",
    "windows-tab": "Task View (Windows key + Tab) is blocked during this exam.",
    "alt-f4": "Closing the window with Alt+F4 is blocked during this exam.",
  } satisfies Record<BlockedKind, string>,
  notice: (what: string) => `${what} Your exam and answers are not affected.`,
  address: "Blocked address:",
  dismiss: "Dismiss",
};

/** The floating safe-demo recovery control. */
export const demoRecovery = {
  title: "Safe demo recovery",
  show: "Show demo recovery",
  hide: "Hide demo recovery",
  start: "Start safe demo",
  emergencyExit: "Emergency exit demo",
  statusUnavailable: "Recovery status unavailable. Use Ctrl+Alt+Shift+F12 or Windows Task Manager.",
  startFailed: "Demo could not start. Recovery checks must pass.",
  exitFallback: "Use Ctrl+Alt+Shift+F12 or Windows Task Manager to exit.",
  status: (phase: string | undefined, reason: string | null | undefined) =>
    `Recovery: ${phase ?? "checking"}${reason ? ` (${reason})` : ""}.${phase === "released" ? " Restart the app for a new demo." : ""}`,
  /** The lease is five minutes unless a development build asked for a longer one. */
  leaseLimit: (minutes: number) => (minutes === 5 ? "Maximum five minutes." : `Maximum ${minutes} minutes (development lease).`),
  details: (leaseLimit: string) =>
    `${leaseLimit} Emergency exit: Ctrl+Alt+Shift+F12 or the button below. Windows security and Task Manager remain available. Forced recovery may lose unsaved in-memory edits. Work already saved on this device remains available for recovery. Exiting does not submit an exam.`,
};

// ── Device protection (main process) ───────────────────────────────────────────────────────────────────────────────
// What each protection observed, in the words the main process reports with it. The computer-check screen words its
// own lines and shows only the forbidden-application detail as is.

const vmLimits = "This is a limited heuristic: it can misjudge some devices and can be evaded.";

export const deviceProtection = {
  notImplemented: "Unavailable: not implemented. Coverage has not been verified.",
  input: {
    notInstalled: "Shortcut controls could not be installed on this device, so ordinary application switching is not restricted.",
    notVerified: "Shortcut controls could not be verified, so ordinary application switching cannot be ruled out.",
    applied: "Ordinary app-switching shortcuts are blocked for this session.",
    notApplied: "Shortcut controls could not be applied; ordinary application switching is not restricted.",
  },
  processes: {
    forbidden: (apps: readonly string[]) =>
      `Close ${apps.join(", ")} yourself, then check again. The exam app does not close applications for you.`,
    unverified: (apps: readonly string[]) =>
      `${apps.join(", ")} appears to be running but could not be verified. Close it, then check again.`,
    uninspectable: "The policy lists an application that this client cannot inspect, so it cannot be ruled out.",
    noneFound: "No forbidden applications were found among the listed names. Only those names are checked; unlisted applications are not inspected.",
    noneListed: "No forbidden applications are listed.",
    failed: "Application inspection failed, so forbidden applications could not be ruled out.",
  },
  surfaces: {
    notApplied: "Could not be applied; protection is reduced.",
    clipboardNotCleared: "Policy does not clear the clipboard.",
    notifications: "App notifications are suppressed and web notification permission is denied. Windows Do Not Disturb and system overlays remain your responsibility.",
    captureUnavailable: "Windows content-capture exclusion is unavailable on this device. Screenshots and recordings are not restricted by the app.",
    clipboardClearable: "The current clipboard can be cleared once at entry. This cannot be undone. Clipboard history and cloud copies are not changed or deleted.",
    clipboardNotClearable: "The clipboard cannot be cleared on this device.",
  },
  vm: {
    detected: (indicators: number) =>
      `This device appears to be a virtual machine (${indicators === 1 ? "1 indicator" : `${indicators} indicators`}), which this exam does not allow. ${vmLimits} If this is a mistake, tell your invigilator.`,
    incomplete: `Some virtual machine checks could not be completed, so a virtual machine cannot be ruled out. ${vmLimits}`,
    notDetected: `No known virtual machine indicators were found. ${vmLimits} This is not proof that the device is untampered.`,
    unavailable: `The virtual machine check could not run, so a virtual machine cannot be ruled out. ${vmLimits}`,
  },
};

/** Every desktop namespace, merged with the shared catalog by `@/strings`. */
export const desktop = {
  testDay, deviceCheck, examPlayer, accessibilityPanel, boot, preflight, examEntry, suspension, signInAgain,
  serviceConnectivity, blockedResource, demoRecovery, readAloud, deviceProtection,
} as const;
