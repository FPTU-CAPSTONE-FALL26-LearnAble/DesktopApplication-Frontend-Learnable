/**
 * Test-day flow (TD-01 → TD-05) — copy riêng của desktop, tiếng Anh theo
 * SRS §5.2 ("All documents, screens and messages are in English").
 * Nguồn: Test-Day Screen-Flow Spec v2 (style B); mã MSG theo spec §6 / SRS §5.3.
 */
const pageTitle = (screen: string) => `${screen} — LearnAble`;

export const testDay = {
  steps: {
    signIn: "Sign in",
    confirmExam: "Confirm exam",
    checkIn: "Check-in",
    devices: "Check devices",
    start: "Start",
  },
  stepsLabel: "Exam steps",
  stepDone: "done",

  identity: {
    connected: "Connected",
    candidate: (name: string, id: string) => `${name} · ${id}`,
    cameraOn: "Camera on",
    noCamera: "No camera – keyboard input",
  },

  footer: {
    repeat: "Repeat",
    repeatKeys: "Ctrl + 5",
    primaryKeys: "Ctrl + Enter",
  },

  common: {
    errorPrefix: "Error:",
    loading: "Loading your exams…",
    loadError: "Your exams could not be loaded. Check the connection and try again.",
    retry: "Try again",
    logOut: "Log out",
    room: "Room",
    seat: "Seat",
    shift: "Shift",
    date: "Date",
    duration: "Duration",
    minutes: (n: number) => `${n} minutes`,
    today: (date: string) => `Today, ${date}`,
  },

  signIn: {
    pageTitle: pageTitle("Sign in"),
    title: "Sign in",
    lead: "To start your exam, enter your university email and password, then press Sign in.",
    next: "Next you will confirm your exam, get checked in by the lecturer, check your camera and speakers, and start.",
    email: "Email",
    password: "Password",
    showPassword: "Show password",
    hidePassword: "Hide password",
    action: "Sign in",
    signingIn: "Signing in…",
    status: "Enter your email and password to continue.",
    statusAfterError: "Type your password again to continue.",
    passwordAgain: "Type your password again. Your email was kept.",
    errRequired: (field: string) => `The ${field} field is required.`, // MSG01
    errInvalid: "Incorrect email or password. Please try again.", // MSG03
    errDeactivated: "Your account has been deactivated. Please contact the administrator.", // MSG04
    errNetwork: "The server could not be reached. Check the connection and try again.",
  },

  confirm: {
    pageTitle: pageTitle("Confirm exam"),
    titleOne: "Is this your exam?",
    leadOne: "Check the subject, room and seat. If they are right, press Confirm exam.",
    titleSeveral: "Choose your exam",
    leadSeveral:
      "You have more than one exam now. Choose the one you are sitting, check the room and seat, then press Confirm exam.",
    legend: "Your exams now",
    action: "Confirm exam",
    confirming: "Confirming…",
    statusOne: "You have one exam now.",
    statusSeveral: "Use the arrow keys to choose.",
    notYours: "Not your exam, room or seat? Tell the lecturer before you continue.",
    availableNow: "Available now",
    opensAt: (time: string) => `Opens for check-in at ${time}`,
    finished: "Finished",
    examTitle: (examName: string, subjectName: string) => `${examName} · ${subjectName}`,
    when: (date: string, start: string, end: string, minutes: number) =>
      `${date} · ${start} » ${end} · ${minutes} minutes`,
    speakOne: (subject: string, exam: string, start: string, end: string, room: string, seat: string) =>
      `Is this your exam? ${subject} ${exam}, today, ${start} to ${end}, room ${room}, seat ${seat}. Press Ctrl+Enter to confirm.`,
    speakSeveral: "Choose your exam. Use the arrow keys to choose, then press Ctrl+Enter to confirm.",
    option: (subject: string, exam: string, start: string, end: string, room: string, seat: string) =>
      `${subject} ${exam}, ${start} to ${end}, room ${room}, seat ${seat}`,
  },

  noExam: {
    title: "There is no exam for you right now",
    lead: "If you should be sitting an exam in this room now, ask the lecturer. They will contact the examiner.",
    next: (exam: string, date: string, time: string) => `Your next exam: ${exam}, ${date} at ${time}.`,
    noMore: "You have no more exams today.",
    status: "Nothing to sit now.",
  },

  checkIn: {
    pageTitle: pageTitle("Wait for check-in"),
    title: "Wait for check-in",
    lead: "The lecturer will come to your seat and check you in. You don't need to do anything: the app moves on by itself.",
    msg11: "You are not checked in yet. Please wait for the lecturer to check you in.", // MSG11
    msg12: "You are checked in. Next, check your camera and speakers.", // MSG12 (đổi)
    action: "Waiting for check-in",
    status: "This step finishes by itself.",
    chooseAnother: "Choose another exam",
  },

  devices: {
    pageTitle: pageTitle("Check devices"),
    title: "Check your camera and speakers",
    lead: (time: string) =>
      `The exam has not started yet. Finish these checks before the shift starts at ${time}.`,
    leadLate: "The exam is already open. The time you spend here is not counted, but the shift end still applies.",
    actions: {
      intro: "Start check",
      camera: "Checking camera…",
      cameraOk: "Continue",
      cameraError: "Try again",
      audio: "Answer with Ctrl+1 or Ctrl+2",
      audioError: "Test again",
      done: "Continue",
    },
    status: {
      intro: "Two checks: camera, then speakers.",
      camera: "Checking your camera.",
      cameraOk: "Camera is working.",
      cameraError: "Try again, or continue without camera.",
      audio: "Did you hear the test sound?",
      audioError: "No sound heard.",
      done: "All checks passed.",
      reporting: "Sending your results…",
    },
    reportError: "Your results could not be sent. Check the connection and try again.",
  },

  start: {
    pageTitle: pageTitle("Start exam"),
    titleWaiting: "Waiting for the exam to open",
    titleReady: "Ready to start",
    lead: (exam: string) =>
      `${exam}. The exam opens by itself when the shift starts. The timer starts only when you press Start exam.`,
    leadReady: (exam: string) => `${exam}. The timer starts when you press Start exam.`,
    msg29: (time: string) => `Your devices are ready. The exam opens at ${time}.`, // MSG29
    msg30: "The exam is open. Press Start exam when you are ready.", // MSG30
    msg31: (time: string, minutes: number) =>
      `The exam is open. The shift ends at ${time}. You will have ${minutes} minutes.`, // MSG31
    msg13: (minutes: number) => `The exam has started. You have ${minutes} minutes.`, // MSG13 (đổi)
    opensIn: "Opens in",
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
    action: "Start exam",
    starting: "Starting…",
    statusWaiting: (time: string) => `Start exam turns on at ${time}.`,
    statusReady: "The timer starts on press.",
    statusLate: "The shift end does not wait.",
    minutesLeft: (minutes: number) =>
      minutes === 1 ? "The exam opens in 1 minute." : `The exam opens in ${minutes} minutes.`,
    errStart: "The exam could not start. It has not started yet: press Start exam to try again.",
    errNotStartable: "The exam is not open yet. Please wait.",
  },

  ended: {
    pageTitle: pageTitle("Exam ended"),
    title: {
      shiftEnded: "This exam has ended",
      cancelled: "This exam was cancelled",
      submitted: "Your exam is finished",
    },
    lead: "Please contact the lecturer in your room.",
    status: "Nothing more to do here.",
  },
} as const;
