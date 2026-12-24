/**
 * Desktop-owned copy: every screen, spoken message and notice this repo writes itself.
 *
 * Copy shared with the web app lives in `src/renderer/shared/strings/en.ts`, synced from learnable-web (never edit
 * it here). Renderer code imports both through `@/strings`, which follows the interface language; the main process
 * imports this file directly. This file is the English copy; its Vietnamese translation is `desktop.vi.ts`, with the
 * same shape. English is the default (SRS §5.2); Vietnamese appears only once the student chooses it.
 *
 * Only types from `@shared/domain` and `@shared/contracts` may be imported here, so the main process can use it too.
 */
import type { Capability, ScheduleRefusal } from "@shared/contracts/preflight";
import type { BlockedKind } from "@shared/contracts/resources";
import type { CameraErrorReason, CameraRule } from "@shared/domain/devices";
import type { GestureSetup } from "@shared/domain/gestures";
import type { CameraUnavailablePolicy } from "@shared/domain/recording";
import type { StartRefusal } from "@shared/domain/start-refusal";
import type { SubmissionError } from "@shared/domain/attempt";

// ── Test-day flow (TD-01 → TD-05) ──────────────────────────────────────────────────────────────────────────────────
// Source: Test-Day Screen-Flow Spec v2 (style B); MSG codes per spec §6 / SRS §5.3.

const pageTitle = (screen: string) => `${screen} — LearnAble`;

export const testDay = {
  entryStatusFailed: "Exam entry could not be verified. Check your connection and try again.",
  retryEntryStatus: "Retry entry status",
  refreshSchedules: "Refresh schedules",
  signOutFailed: "Unable to clear secure sign-in storage. Please try signing out again.",
  steps: {
    signIn: "Sign in",
    confirmExam: "Confirm exam",
    checkIn: "Check-in",
    devices: "Check device",
    start: "Exam entry",
  },
  stepsLabel: "Exam steps",
  stepDone: "done",
  stepCurrent: "current step",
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
    preferencesSynced:
      "Your saved accessibility settings have been applied. You can adjust them any time with the Accessibility button.",
  },

  welcome: {
    pageTitle: pageTitle("Welcome"),
    title: "Welcome to LearnAble",
    lead: "Choose what you want to do.",
    choicesLabel: "What do you want to do?",
    website: {
      title: "Sign in on the LearnAble website",
      description: "Study, practise and see your results in your web browser.",
      /** Read after the name, so the student knows the app stays open behind the browser. */
      opensBrowser: "Opens in your web browser.",
    },
    exam: {
      title: "Continue to take an exam",
      description: "Sign in here with your student code to sit today's exam.",
    },
    status: "Choose sign in on the website, or continue to take an exam.",
  },

  signIn: {
    pageTitle: pageTitle("Sign in"),
    title: "Sign in",
    lead: "To start your exam, enter your student code and password, then press Sign in.",
    next: "Next you will confirm your exam, get checked in, check your device, and start.",
    email: "Student code",
    emailPlaceholder: "Enter your student code",
    password: "Password",
    passwordPlaceholder: "Enter your password",
    showPassword: "Show password",
    formLabel: "Sign-in form",
    introLabel: "About signing in",
    hidePassword: "Hide password",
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

  faceSignIn: {
    button: "Sign in with face",
    usePassword: "Use password instead",
    lead: "Sign in with your face, or use your password instead.",
    notice: "The camera takes pictures of your face and compares them with student ID photos. The pictures are not kept.",
    cancel: "Cancel",
    cameraLabel: "Camera",
    opening: "Opening the camera.",
    matching: "Checking your face.",
    busy: "The server is busy. Please wait.",
    signingIn: "Signing in.",
    confirmHeading: (displayName: string, universityName: string, studentCode?: string) =>
      studentCode
        ? `Are you ${displayName}, student code ${studentCode}, from ${universityName}?`
        : `Are you ${displayName}, from ${universityName}?`,
    confirmYes: "Yes, sign me in",
    confirmNo: "No, that's not me",
    framing: {
      noImage: "The camera has no picture. Check that it is not covered.",
      noFace: "I can't see your face. Face the screen.",
      multipleFaces: "I can see more than one person. Please make sure you are alone.",
      tooSmall: "Move closer.",
      tooLarge: "Move back a little.",
      moveLeft: "Move to your left.",
      moveRight: "Move to your right.",
      lowerHead: "Lower your head a little.",
      raiseHead: "Raise your head a little.",
      good: "Hold still.",
    },
    errNotClear: "Your face was not clear enough. Try again.",
    errNoMatch: "We couldn't recognise you. Try again, or use your password.",
    errTicketInvalid: "That took too long. Try again or use your password.",
    errRateLimited: "The server is still busy. Try again, or use your password.",
    errUnavailable: "Face sign-in is not available. Use your password.",
    errCameraOpen: "The camera could not be opened. Use your password.",
    errFramingTimeout: "I couldn't get a clear view. Use your password, or try again.",
  },

  changePassword: {
    pageTitle: pageTitle("Change password"),
    title: "Change your password",
    formLabel: "Change password form",
    lead: "Your account needs a new password before you can sit an exam. Enter the password you just signed in with, then choose a new password and type it twice.",
    current: "Current password",
    currentPlaceholder: "Enter your current password",
    next: "New password",
    nextPlaceholder: "Enter a new password",
    confirm: "Confirm new password",
    confirmPlaceholder: "Re-enter your new password",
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
      "Check the subject, room and seat. If they are right, press Confirm.",
    titleSeveral: "Choose your exam",
    leadSeveral:
      "You have more than one exam now. Choose the one you are sitting, check the room and seat, then press Confirm.",
    legend: "Your exams now",
    action: "Confirm",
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
    ) => `${[subject, exam].filter(Boolean).join(" ")}, ${start} to ${end}, room ${room}, seat ${seat}`,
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
    msg11: "You are not checked in yet.", // MSG11
    /** Checked in, but the exam service does not let the student on yet (MSG12). */
    checkedIn: "You are checked in. The exam will start when it is opened.",
    msg12: "You are checked in. The exam will start when it is opened. Next, check your camera and speakers.", // MSG12
    action: "Waiting for check-in",
    blockedAction: "Entry blocked",
    chooseAnother: "Choose another exam",
  },

  devices: {
    pageTitle: pageTitle("Check devices"),
    title: "Check your camera, microphone and speakers",
  },

  start: {
    pageTitle: pageTitle("Waiting for your exam"),
    titleWaiting: "Waiting for the exam to be opened",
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
    /** The exam's name; the heading and the status say what is happening. */
    lead: (exam: string) => `${exam}.`,
    msg29: "You are checked in. Your devices are ready, and the exam will start when it is opened.",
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
        "The exam has not been opened yet. Please wait here. When it is opened, you will review the exam rules and computer checks before entering.",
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
    /** One line of the list: the exam service's gesture and action codes in words. */
    binding: (gestureCode: string, actionCode: string) => `${codeName(gestureCode)}: ${codeName(actionCode)}`,
    status: "Press Ctrl+Enter to update.",
    action: "Update",
  },

  consent: {
    pageTitle: pageTitle("What this exam records"),
    title: "What this exam records",
    lead: {
      both: "During this exam the app keeps a record of what happens on this computer, and records your camera. Please read what is recorded, then press I agree.",
      activity: "During this exam the app keeps a record of what happens on this computer. Please read what is recorded, then press I agree.",
      recording: "This exam records your camera. Please read what is recorded, then press I agree.",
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
      Block: "You need a working camera to take this exam. If it stops during the exam, keep answering: the invigilator is told at once.",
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
    /** Under "You have checked out of the exam": the heading already says it, so only what to do now. */
    checkedOutLead: "You can log out now.",
    status: "Nothing more to do here.",
  },

  /** After submitting, only the lecturer can check the student out of the room (the exam service requires it). */
  checkOut: {
    label: "Leaving the exam room",
    waiting: "Stay at your seat. Your lecturer will check you out of the exam room.",
    checkedOut: "Your lecturer has checked you out. You can log out now.",
    checkAgain: "Check again",
  },

  /**
   * The exam service's entry-status announcement is Vietnamese prose, so it is never shown as sent: its `messageCode`
   * picks the English copy here. A code not listed falls back to the screen's own wording.
   */
  entryMessages: {
    EXAM_CHECK_IN_REQUIRED: "You are not checked in yet.",
    STUDENT_ABSENT: "You have been recorded as absent from this exam. Please contact the lecturer in your room.",
    EXAM_WAITING_FOR_OPEN: "You are checked in. Please wait for the exam to be opened.",
    EXAM_READY_TO_START: "The exam is open. You can start now.",
    EXAM_IN_PROGRESS: "You have an exam in progress. Your session is being restored.",
    EXAM_SUBMITTED: "You have submitted your exam. Please wait for the lecturer to check you out of the room.",
    EXAM_CHECKED_OUT: "You have checked out of the exam room.",
    EXAM_SEAT_UNAVAILABLE: "Your seat is not available right now. Please contact the lecturer in your room.",
    EXAM_OPEN_STATE_INVALID: "The exam has not been opened correctly. Please contact the lecturer in your room.",
    EXAM_UNAVAILABLE: "This exam is not available right now.",
    /** EXAM_ENTRY_CLOSED, before the shift starts. */
    entryNotYet: (time: string) => `The exam is open, but you can start only from ${time}. The app moves you on by itself.`,
    /** EXAM_ENTRY_CLOSED, once the shift has started. */
    entryClosed: "The time to start this exam has ended. Please contact the lecturer in your room.",
    /** A blocked state the desktop has no copy for. */
    blockedUnknown: "You cannot enter this exam right now.",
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
    : reason === "reserved"
      ? `${codeName(gestureCode)} is set to ${codeName(actionCode)}, but a closed fist held for 5 seconds submits the exam, so it does nothing else. Use the keyboard for it.`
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

  // ── Spoken guidance (spec §8). One screen: camera, then microphone, then the test sound. ───────────────────────
  intro:
    "Your camera, microphone and speakers are checked on this screen. Sit facing the screen. Checking your camera now. Press Ctrl+5 at any time to hear where the check stands.",
  checkingCamera: "Checking camera, please wait.",
  cameraOk: "Camera working. You are in the frame.",
  handNotDetected: "Hand not detected. Keyboard input is now active.", // MSG15
  /** Said when the student continues without a camera; only an exam that flags it says so. */
  cameraSkipped: (rule: CameraRule): string =>
    `Continuing without a camera. Keyboard input is now active.${rule === "flag" ? " Your invigilator will be told." : ""}`,
  gestureNotices,
  /** Spoken on the camera result: hand detection is mentioned only when gesture input is offered. */
  cameraResult: (gestureAvailable: boolean, setup: GestureSetup | undefined): string => [
    deviceCheck.cameraOk,
    ...(gestureAvailable || setup?.settings.enabled === false ? [] : [deviceCheck.handNotDetected]),
    ...gestureNotices(setup),
  ].join(" "),
  /** The camera failed. What comes after "try again" depends on whether the exam lets the student go on without one. */
  cameraError: (reason: CameraErrorReason, rule: CameraRule): string =>
    `Camera problem. ${cameraReasonText[reason]}. Check your webcam and sit facing the screen, then press Ctrl+Enter to try again. ${{
      required: "This exam needs a working camera. If it still does not work, raise your hand to call the invigilator.",
      flag: "You can also choose Continue without camera: your invigilator will be told.",
      optional: "You can also choose Continue without camera.",
    }[rule]}`,
  /** Said once the camera has settled: the microphone is listening. */
  sayName: "Now say your full name, so we can check your microphone.",
  micOk: "Microphone working.",
  micQuiet:
    "We can't hear you through the microphone. Check that it is not muted, or choose another one. It keeps listening while the speakers are tested.",
  micNone: "No microphone found. You can still take the exam; your lecturer will be told.",
  /** Said as the test sound plays and every 15 s without an answer; names the output. */
  soundQuestion: (output?: string): string =>
    `Test sound playing${output ? ` on ${output}` : ""}. If you hear it, press Ctrl+Enter to continue. If not, press Ctrl+2. Press Ctrl+3 to play it again.`,
  noOutput:
    "No audio output device was found. Plug in your headphones and press Ctrl+Enter to check again. If that does not help, raise your hand to call the lecturer.",
  allOutputsTried: (total: number): string =>
    `The sound was not heard on any of the ${total} ${total === 1 ? "output" : "outputs"}. Check that your headphones are plugged in and the volume is up, then press Ctrl+3 to play it again. If you still hear nothing, raise your hand to call the lecturer.`,
  deviceSwitch: (label: string, index: number, total: number): string =>
    `${label}, ${index} of ${total}.`,
  cameraReason: (reason: CameraErrorReason): string => cameraReasonText[reason],

  // ── On-screen text. No ✓ / ✕ / ⚠ characters: icons and tone carry the state, the words read on their own. ──────
  ui: {
    // Thanh trên cùng — placeholder cho tới khi nối dữ liệu phiên thi (TODO).
    topbar: {
      candidate: { id: "[STUDENT ID]", name: "[STUDENT NAME]" },
      connected: "Connected",
      examMeta: "[Exam name] · [Shift time]",
      deviceCheck: "Device check",
      waiting: "Waiting screen",
    },
    title: "Check your camera, microphone and speakers",
    lead: "Sit facing the screen and say your name. When you hear the test sound, choose Yes, I hear it.",
    devicesLabel: "Device check results",
    status: {
      checking: "Checking…",
      working: "Working",
      problem: "Problem",
      waiting: "Waiting",
      listening: "Listening",
      notHeard: "Not heard yet",
      notFound: "Not found",
      skipped: "Skipped",
      question: "Your answer",
    },
    camera: {
      label: "Camera",
      previewLabel: "Live camera preview",
      checking: "Checking that you are in the frame.",
      ok: "You are in the frame.",
      problem: (reason: CameraErrorReason, attempt: number) => `${cameraReasonText[reason]}. Attempt ${attempt}.`,
      fix: "Check the webcam cable and remove any cover, sit in front of the screen alone, then try again.",
      skipped: (rule: CameraRule) =>
        rule === "flag" ? "No camera. You answer with the keyboard, and your invigilator is told." : "No camera. You answer with the keyboard.",
      /** Shown under a camera problem when the exam cannot be taken without a camera. */
      required: "This exam needs a working camera. If it still does not work, raise your hand to call the invigilator.",
      continueWithout: "Continue without camera",
      gestureSettings: "Gesture settings",
      input: "Answer with:",
      inputGesture: "Hand gestures or keyboard.",
      inputKeyboard: "Keyboard. Hand gestures are not available.",
      inputGesturesOff: "Keyboard. Your university has turned hand gestures off.",
    },
    mic: {
      label: "Microphone",
      waiting: "Starts after the camera check.",
      listening: "Say your full name.",
      ok: "We can hear you.",
      quiet: "We can't hear you. Check that the microphone is not muted, or choose another one.",
      none: "No microphone found. You can still take the exam; tell your lecturer.",
      inputLevel: "Input level",
      levelQuiet: "Too quiet",
      levelOk: "OK",
      levelLoud: "Too loud",
    },
    speaker: {
      label: "Speakers",
      waiting: "The test sound plays after the microphone check.",
      question: (output: string) => `Did you hear the test sound on ${output}?`,
      allTried:
        "Not heard on any output. Plug your headphones in all the way and turn the volume up, then play the sound again. Still nothing? Raise your hand to call the lecturer.",
      none: "No audio output found. Plug in your headphones, then check again.",
      playAgain: "Play sound again",
      notHeard: "No, I don't hear it",
    },
    actions: {
      checking: "Checking camera…",
      retryCamera: "Try camera again",
      rescanOutputs: "Check speakers again",
      playSound: "Play test sound",
      heard: "Yes, I hear it",
    },
    hints: {
      label: "Keyboard shortcuts",
      repeat: "Repeat status",
    },
    /** Shown and said for a device Windows gives no name for. */
    fallbackNames: { camera: "Camera", microphone: "Microphone", speaker: "Speaker" },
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
  /** The recorded-audio button above an essay or coding question. */
  audioGroup: "Question audio",
  playQuestionAudio: "Play question audio (Ctrl+5)",
  playScenarioAudio: "Play scenario audio",
  /** Speaker buttons beside a choice question's text and its options; listening never chooses an option. */
  listenQuestion: "Listen to the question",
  listenOption: (letter: string) => `Listen to option ${letter}`,
  stopAudio: "Stop audio",
  audioLoading: "Loading audio…",
  audioUnavailable: "Audio for this item is not available. The text on screen is the same.",
  /**
   * Ctrl+Shift+5 reads a question through: this lead-in first, "Option A" before each option, then a tone and the end
   * line, so a listener knows where the question stops and how many options follow (review 2026-12-10).
   */
  readingIntro: (number: number, total: number, kind: string, optionCount: number, answered = false) =>
    `Question ${number} of ${total}${answered ? ", answered" : ""}. ${kind}${optionCount > 0 ? `, ${optionCount} ${optionCount === 1 ? "option" : "options"}` : ""}.`,
  readingKindSingle: "Multiple choice, choose one",
  readingKindMultiple: "Multiple response, choose all that apply",
  readingOption: (letter: string) => `Option ${letter}.`,
  readingEnd: (number: number) => `End of question ${number}. Press Control Shift 5 to hear it again.`,
  /** Ctrl+Left on the first question, Ctrl+Right on the last: the keys never leave the questions. */
  firstQuestion: "This is the first question.",
  lastQuestion: "This is the last question.",
  /** Options switch: a choice question reads itself through when it opens. */
  readOnOpen: "Read questions aloud when opened",
  readOnOpenHint:
    "Each multiple choice question reads itself through when you open it: its number, the question, then each option. Esc stops it. On by default when a screen reader is running.",
  singleChoice: "Multiple choice",
  multipleResponse: "Multiple response",
  coding: "Coding (C)",
  essay: "Essay",
  plantUml: "PlantUML",
  /** Added to an Essay question's text, so the limit is read with the question. */
  essayWordLimit: (maxWords: number) => `Word limit: ${maxWords.toLocaleString("en-US")} words.`,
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
  /**
   * Spoken once when a restarted exam reopens on the question (or Review) the student was on, where the contents
   * heading and its time left are not read (UC-18).
   */
  resumedAt: (where: string, minutes: number) =>
    `Exam resumed on ${where}. Your answers are kept. Time remaining: about ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
  resumedQuestion: (number: number) => `question ${number}`,
  resumedReview: "Review",
  /** Read with the contents heading after the time left: where the list of controls is. */
  controlsHint: "Press F1 for your keyboard shortcuts and hand gestures.",
  /** Ctrl+5 where no question is open, and Ctrl+T anywhere in the attempt. */
  screenSummary: {
    timeLeft: (minutes: number) => `About ${minutes} ${minutes === 1 ? "minute" : "minutes"} left.`,
    lessThanAMinute: "Less than a minute left.",
    timeUp: "Time is up. Editing is closed.",
    /** `button`: the briefing's one button, as printed on it. */
    briefingNext: (button: string) => `Next: the ${button} button.`,
    reviewNext: (button: string) => `Tab to a question to open it, or go on to the ${button} button.`,
  },
  /** Options → Keyboard and gestures: the controls in force in this attempt. */
  controls: {
    /** The key that opens the list, as ARIA names it; also shown beside its Options row. */
    openKey: "F1",
    shortcutActions: {
      nextQuestion: "Next question",
      prevQuestion: "Previous question",
      optionA: "Choose option A",
      optionB: "Choose option B",
      optionC: "Choose option C",
      optionD: "Choose option D",
      read: "Read what has focus",
      toggleAudio: "Pause or play the question's recording",
      nextItem: "Move to the next control",
      prevItem: "Move to the previous control",
      activate: "Activate the control that has focus",
    },
    gestureActions: {
      next: "Next question",
      prev: "Previous question",
      confirm: "Choose the next option",
      optionA: "Choose option A",
      optionB: "Choose option B",
      optionC: "Choose option C",
      optionD: "Choose option D",
      read: "Read what has focus",
    },
    /** BR-19: listed with the gestures whenever gesture input is offered. */
    submitHold: { action: "Submit the exam (opens the confirmation)", gesture: "Closed fist held for 5 seconds" },
    gestures: {
      OPEN_PALM: "Open palm",
      CLOSED_FIST: "Closed fist",
      THUMB_UP: "Thumb up",
      THUMB_DOWN: "Thumb down",
      TWO_FINGERS: "Two fingers",
      ONE_FINGER: "One finger",
    },
    /** Key names in the list; the screen reader reads them joined with "+". */
    modifiers: { ctrl: "Ctrl", alt: "Alt", shift: "Shift", meta: "Windows" },
    keys: {
      ArrowUp: "Up arrow", ArrowDown: "Down arrow", ArrowLeft: "Left arrow", ArrowRight: "Right arrow",
      PageUp: "Page Up", PageDown: "Page Down", Home: "Home", End: "End", Space: "Space", Enter: "Enter", Escape: "Esc",
      OptionDigits: "1 to 4",
    } as Record<string, string>,
    replayAudio: "Play the question's recording again, or read the question where it has none. Off a question, say where you are and what comes next",
    timeLeft: "Say how much time is left",
    playEveryRecording: "Read the question through: its number, the question, then each option",
    playOptionRecording: "Play an option's recording without choosing it (1 for A to 4 for D); while reading through, jump to that option",
    chooseHeardOption: "Choose the option being read",
    nextQuestionKey: "On a choice question, open the next question",
    previousQuestionKey: "On a choice question, open the previous question",
    stopRecording: "Stop the recording",
    submitExam: "Submit exam",
    showList: "Show or hide this list",
    toggleGestures: "Switch gesture input on or off",
    gesturesUnavailable: "Hand gestures cannot be used on this computer because the camera check did not pass. Use the keyboard.",
    gesturesSwitchedOff: "Gesture input is switched off. Switch it on with Alt+G or the Gesture input switch at the top of the screen.",
  },
  /** Top-bar gesture switch (FR-05 / RULE-08). Visible label matches the accessible name (WCAG 2.5.3). */
  gestureToggle: {
    label: "Gesture input",
    /** As aria-keyshortcuts (ARIA key token). */
    shortcut: "Alt+G",
    dismissNotice: "Dismiss notice",
  },
  /** Floating webcam preview shown while hand gestures are active during an exam. */
  gestureCamera: {
    regionLabel: "Hand gesture camera",
    title: "Gesture camera",
    hide: "Hide camera preview",
    show: "Show camera preview",
    hideButton: "Hide",
    showButton: "Show camera",
    gestureLabel: "Gesture",
    confidenceLabel: "Confidence",
    actionLabel: "Action",
    noHand: "No hand",
    noGesture: "None",
    noAction: "—",
  },
  /** Camera recording during the exam (proctoring). Said once, politely; answering never waits on the camera. */
  recording: {
    started: "Camera recording is on for this exam.",
    resumed: "The camera is working again. Camera recording is on.",
    unavailable: "Camera recording has stopped because the camera is not available. Keep answering. Your invigilator can see this.",
    denied: "Camera recording cannot start because camera access is blocked. Keep answering. Your invigilator can see this.",
  },
  /** Said once, politely, when answers can no longer reach the service and no lockdown banner already says so. */
  offlineNotice: "The exam service cannot be reached. You can keep answering. Your answers are saved on this device and will be sent when the service is reachable.",
  /** MSG16. Said assertively, with the warning tone, when the camera has seen no one for a few seconds, and repeated while it stays so. */
  outOfFrame: "Please return to the camera frame.",
  /** Shown under the MSG16 notice. */
  outOfFrameDetail: "The camera cannot see you. Your answers are kept and the time keeps running.",
  /** Said once, politely, when the camera sees the student again. */
  backInFrame: "You are back in the camera frame.",
  /** Said assertively, with the warning tone, when the camera has seen more than one person for a few seconds, and repeated while it stays so. */
  anotherPerson: "Another person is in the camera frame. Only you may be in the frame during the exam.",
  /** Shown under the another-person notice. */
  anotherPersonDetail: "Ask anyone near you to move out of the camera's view. Your answers are kept and the time keeps running.",
  /** Said once, politely, when the camera sees only the student again. */
  aloneInFrame: "Only you are in the camera frame now.",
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
    /** The exam service has no record of the attempt, so recovering or submitting cannot succeed: only staff can help. */
    attemptMissing: {
      title: "Exam attempt not found",
      message: "The exam service has no record of this attempt. Your answers are kept on this device. Contact your examiner.",
      action: "Check again",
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
    /** MSG17: shown and announced when the student requests submission. */
    description: (answered: number, total: number) =>
      `You answered ${answered} of ${total} questions. Press Ctrl+Shift+Enter again to submit, or Escape to continue.`,
    continue: "Continue exam",
    confirm: "Confirm submission",
  },
  receipt: {
    label: "Submission receipt",
    title: "Exam submitted",
    confirmed: "Submission confirmed. Editing is closed.",
    detailsLabel: "Submission details",
    outcomesHeading: "Answers still saving when you submitted",
    storageFailed: "Local answer storage failed. Retry storage to retain your unapplied selections.",
    retryStorage: "Retry storage",
    pendingRetained: "Pending local selections are retained separately and are not confirmed as accepted.",
    student: "Student",
    studentCode: "Student code",
    exam: "Exam",
    subject: "Subject",
    room: "Room",
    seat: "Seat",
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
  title: "Accessibility settings",
  description: "Changes apply right away and are kept on this computer.",
  textSize: "Text size",
  scale: (n: number) => (n === 100 ? "100% (default)" : `${n}%`),
  readAloud: "Read aloud",
  readAloudHint:
    "Speaks screen messages with the computer voice. Leave this off if you use NVDA or Narrator, or you will hear everything twice. Alt+R turns it on or off on any screen.",
  theme: "Colour theme",
  zoom: "Zoom",
  zoomLevel: (n: number) => (n === 100 ? "100% (default)" : `${n}%`),
  speechRate: "Reading speed",
  speechRateValue: (rate: number) => (rate === 1 ? "Normal speed (default)" : `${rate} times normal speed`),
  actionSounds: "Action sounds",
  actionSoundsHint:
    "Plays a short tone when you choose an answer, move between questions, save, or something needs your attention. The spoken messages stay the same.",
  actionSoundVolume: "Sound volume",
  actionSoundVolumeValue: (percent: number) => `${percent}%`,
  actionSoundStyle: "Sound style",
  actionSoundStyles: {
    soft: "Soft",
    bright: "Bright",
    square: "Retro",
  },
};

// ── Read aloud ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** The words Read aloud adds to an element's name, as a screen reader would say them. */
export const readAloud = {
  roles: {
    button: "Button",
    link: "Link",
    tab: "Tab",
    checkbox: "Checkbox",
    editText: "Edit text",
    password: "Password field",
    comboBox: "Combo box",
    switch: "Switch",
    slider: "Slider",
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
  checked: "Checked",
  notChecked: "Not checked",
  partlyChecked: "Partly checked",
  on: "On",
  off: "Off",
  expanded: "Expanded",
  collapsed: "Collapsed",
  currentStep: "Current step",
  /** An empty text field. */
  blank: "Blank",
  /** A filled password field: how much is typed, never what. */
  characters: (count: number) => `${count} ${count === 1 ? "character" : "characters"}`,
  /** A long text box: its length instead of its text. */
  words: (count: number) => `${count} ${count === 1 ? "word" : "words"}`,
  /** Typing echo for a typed space. */
  space: "Space",
};

/** Turning Read aloud on and off from the keyboard, the start-up hint, and the warning about hearing two voices. */
export const readAloudControl = {
  /** As aria-keyshortcuts and as printed. */
  keys: "Alt+R",
  pauseKeys: "Alt+P",
  turnedOn: "Read aloud on. Press Alt R to turn it off.",
  turnedOff: "Read aloud off.",
  /** Spoken once at start-up when no screen reader is running, so a student who cannot see the screen can find it. */
  startHint: "To hear this app read aloud, press Alt R.",
  /** Printed on the first screen. */
  hint: "Press Alt+R to turn Read aloud on or off.",
  twoVoices: {
    label: "Read aloud and your screen reader",
    message: "A screen reader is running and Read aloud is on, so you may hear everything twice.",
    turnOff: "Turn off Read aloud",
    keep: "Keep Read aloud on",
  },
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
    emergencyExit: "Emergency exit: Ctrl+Alt+Shift+F12 leaves at once. Unsaved answers may be lost. Leaving does not hand in the exam.",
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
  recoveryHint: "Use emergency recovery if needed. After a release, restart the app; it re-reads your attempt from the exam service before you can answer again.",
};

/** Nothing is uploaded (ADR 0011): the security log stays on this computer, and the copy says so. */
const securityLogLocalOnly = "Security events are logged on this computer only, not sent to the exam service.";

/** Why answering is suspended and how the student recovers. There is no staff authorization (ADR 0009). */
export const suspension = {
  title: "Answering is suspended",
  reasons: {
    "forbidden-process-detected": "A forbidden app is running.",
    "process-inspection-unavailable": "Running apps could not be checked.",
    "required-window-control-failed": "An exam window control stopped working.",
    "required-input-control-failed": "The keys that block app switching stopped working. Answering resumes when they work again.",
    "service-disconnected": "The exam service could not be reached for 30 seconds. Answering resumes when it is back.",
    "deadline-expired": "The exam time has ended.",
    "submission-reconciliation": "The exam is submitted and is being confirmed.",
    "sign-in-refused": "Your sign-in ended. Sign in again below to continue.",
  } as Record<string, string>,
  genericReason: "An exam requirement changed.",
  reassurance: "Your answers are saved. The clock keeps running to the original deadline.",
  closeApps: (apps: readonly string[]) => `Close ${apps.join(", ")}. The exam app will not close it for you.`,
  staffCannotResume: "To continue, fix this, then use emergency recovery or restart the app. Staff cannot resume it for you.",
  loggingDegraded: (unrecorded: number) =>
    `${securityLogLocalOnly} ${unrecorded} recent event${unrecorded === 1 ? "" : "s"} could not be logged. Your answers are not affected.`,
  loggingTrimmed: (dropped: number) =>
    `${securityLogLocalOnly} ${dropped} older event${dropped === 1 ? " was" : "s were"} removed, so the log is not complete.`,
  loggingOn: `${securityLogLocalOnly} An administrator can change this log.`,
  emergencyNote: "Emergency recovery (Ctrl+Alt+Shift+F12) ends the restrictions. It does not submit the exam.",
};

/** The re-sign-in prompt shown when the exam service refused to renew the sign-in during an attempt. */
export const signInAgain = {
  title: "Sign in again to continue",
  explain: "Your sign-in ended, so answering is paused. Sign in with the account you started this exam with. Your answers are kept and the clock keeps running.",
  identifier: "Student code",
  password: "Password",
  submit: "Sign in and continue",
  busy: "Signing in…",
  restored: "You are signed in again. Answering resumes.",
  error: (message: string) => `Error: ${message}`,
  otherAccount: "That is a different account. Use the account you started this exam with.",
  passwordChange: "This account needs a new password first. Ask your lecturer for help.",
  invalid: "Incorrect student code or password. Try again.",
  notStudent: "This exam needs a student account. Use the account you started this exam with.",
  notAccepted: "The exam service did not accept that sign-in. Try again.",
  unavailable: "Your sign-in could not be checked. Check the connection and try again.",
};

/** Main's view of exam-service reachability, announced once per change. */
export const serviceConnectivity = {
  interrupted: "Connection to the exam service lost. Keep answering. Your answers are saved and will be sent when it is back.",
  disconnected: "Answering is paused because the exam service cannot be reached. Your answers are saved, and answering resumes when it is back.",
  restored: "Connection to the exam service restored.",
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
    reload: "Reloading is not available during the exam.",
    "context-menu": "The context menu is not available in this exam.",
    "alt-tab": "Switching applications with Alt+Tab is blocked during this exam.",
    "alt-esc": "Switching applications with Alt+Esc is blocked during this exam.",
    "ctrl-esc": "The Start menu shortcut (Ctrl+Esc) is blocked during this exam.",
    "windows-key": "The Windows key is blocked during this exam.",
    "windows-tab": "Task View (Windows key + Tab) is blocked during this exam.",
    "alt-f4": "Closing the window with Alt+F4 is blocked during this exam.",
  } satisfies Record<BlockedKind, string>,
  notice: (what: string) => `${what} Your answers are not affected.`,
  address: "Blocked address:",
  dismiss: "Dismiss",
};

/** The floating recovery notice shown after restrictions were released. */
export const demoRecovery = {
  label: "Exam recovery",
  title: "Exam restrictions released",
  show: "Show exam recovery",
  hide: "Hide exam recovery",
  statusUnavailable: "Recovery status unavailable. Use Ctrl+Alt+Shift+F12 or Windows Task Manager.",
  exitFallback: "Use Ctrl+Alt+Shift+F12 or Windows Task Manager to exit.",
  status: (phase: string | undefined, reason: string | null | undefined) =>
    `Recovery: ${phase ?? "checking"}${reason ? ` (${reason})` : ""}.${phase === "released" ? " Restart the app to continue the exam." : ""}`,
  leaseLimit: (minutes: number) => `Restrictions last at most ${minutes} minutes.`,
  details: (leaseLimit: string) =>
    `${leaseLimit} Emergency exit: Ctrl+Alt+Shift+F12. Windows security and Task Manager remain available. Forced recovery may lose unsaved in-memory edits. Work already saved on this device remains available for recovery. Exiting does not submit an exam.`,
};

// ── Device protection (main process) ───────────────────────────────────────────────────────────────────────────────
// What each protection observed. The main process reports these in English, as diagnostics nobody sees: it has no
// interface language. The one line a student reads,
// `processes.forbidden`, the computer-check screen words itself in the student's language from the app names main
// sends with the check (`Observation.applications`). Every other line on that screen is its own (`preflight`).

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

// ── Language ───────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The language switch's desktop-only lines. Its label, its shortcut and "Language: English" are the shared
 * `app.language`. The language stays as it is from starting the exam until the exam ends: changing it renders every
 * screen again from scratch, which the exam player must never do.
 */
export const language = {
  locked: "The language can't be changed during the exam. You can change it once the exam ends.",
  /** Printed on the first screen, after the Read aloud hint. */
  hint: "Press Alt+L to switch between English and Tiếng Việt.",
};

/** Every desktop namespace, merged with the shared catalog by `@/strings`. */
export const desktop = {
  testDay, deviceCheck, examPlayer, accessibilityPanel, boot, preflight, examEntry, suspension, signInAgain,
  serviceConnectivity, blockedResource, demoRecovery, readAloud, readAloudControl, deviceProtection, language,
} as const;
