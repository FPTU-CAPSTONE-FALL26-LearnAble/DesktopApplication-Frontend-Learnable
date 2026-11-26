/**
 * Test-day flow (TD-01 → TD-05) — copy riêng của desktop, tiếng Anh theo
 * SRS §5.2 ("All documents, screens and messages are in English").
 * Nguồn: Test-Day Screen-Flow Spec v2 (style B); mã MSG theo spec §6 / SRS §5.3.
 */
import type { StartRefusal } from "@shared/domain/start-refusal";
import type { CameraUnavailablePolicy } from "@shared/domain/recording";

const pageTitle = (screen: string) => `${screen} — LearnAble`;

export const testDay = {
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
    lead: "To start your exam, enter your university email or student code and password, then press Sign in.",
    next: "Next you will confirm your exam, get checked in by the lecturer, check your camera and speakers, and start.",
    email: "Email or student code",
    password: "Password",
    showPassword: "Show password",
    formLabel: "Sign-in form",
    introLabel: "About signing in",
    hidePassword: "Hide password",
    action: "Sign in",
    signingIn: "Signing in…",
    status: "Enter your email or student code and password to continue.",
    statusAfterError: "Type your password again to continue.",
    passwordAgain: "Type your password again. Your email or student code was kept.",
    errRequired: (field: string) => `The ${field} field is required.`, // MSG01
    errInvalid: "Incorrect email, student code or password. Please try again.", // MSG03
    errStudent: "This desktop exam flow requires a student account.",
    errStorage: "Your sign-in could not be saved securely. Please try again.",
    errResponse: "The server returned an invalid sign-in response. Please try again or contact support.",
    errValidation: "Check your email or student code and password, then try again.",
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
    titleWaiting: "Waiting for your lecturer to open the exam",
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
      `${exam}. You will enter automatically when your lecturer opens the exam.`,
    /** Once entry stopped (an error, a refusal or the rules review), nothing happens automatically. */
    leadStopped: (exam: string) => `${exam}.`,
    msg29: "Your devices are ready. Please wait for your lecturer to open the exam.",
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
        "The exam has not been opened yet. Please wait here. You will enter automatically when your lecturer opens it.",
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
