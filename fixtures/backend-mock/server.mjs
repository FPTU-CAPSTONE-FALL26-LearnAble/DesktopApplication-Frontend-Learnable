// ==============================================================================
// LearnAble Desktop — Isolated Backend HTTP Mock Server
// Mirrors real ASP.NET API endpoints (http://54.79.78.167:8080/swagger/v1/swagger.json)
// without frontend service-worker coupling, complex moving time windows, or localStorage leaks.
// Run with: node fixtures/backend-mock/server.mjs
// ==============================================================================

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { CAMERA_POLICIES, CONSENT_SCENARIOS, createConsentMock } from "./consent.mjs";
import { createActivityMock } from "./activity.mjs";
import { createMonitoringMock } from "./monitoring.mjs";
import { createRecordingMock } from "./recording.mjs";

const PORT = Number(process.env.MOCK_API_PORT || 4000);
const BASE = "/api/v1";

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const iso = (time = Date.now()) => new Date(time).toISOString();

// Fixed IDs for predictable testing
const UNIVERSITY_ID = "10101010-0000-0000-0000-000000000002";
const USER_ID = "33333333-0000-0000-0000-000000000001";
const SCHEDULE_ID = id(1);
const ENROLLMENT_ID = id(101);
const PAPER_ID = id(500);

const QUESTIONS = [
  {
    attemptQuestionId: id(1001),
    questionType: "Single",
    position: 1,
    content: "Which hardware component is considered the primary input device for alphanumeric text?",
    maxWords: null,
    audio: null,
    referenceAnswer: null,
    options: [
      { optionId: id(2001), position: 1, label: "A", content: "Keyboard", audio: null, isCorrect: null },
      { optionId: id(2002), position: 2, label: "B", content: "Monitor", audio: null, isCorrect: null },
      { optionId: id(2003), position: 3, label: "C", content: "Mouse", audio: null, isCorrect: null },
      { optionId: id(2004), position: 4, label: "D", content: "Printer", audio: null, isCorrect: null },
    ],
  },
  {
    attemptQuestionId: id(1002),
    questionType: "Multiple",
    position: 2,
    content: "Which of the following are examples of volatile memory or internal processor storage?",
    maxWords: null,
    audio: null,
    referenceAnswer: null,
    options: [
      { optionId: id(2011), position: 1, label: "A", content: "RAM (Random Access Memory)", audio: null, isCorrect: null },
      { optionId: id(2012), position: 2, label: "B", content: "CPU Registers", audio: null, isCorrect: null },
      { optionId: id(2013), position: 3, label: "C", content: "Solid State Drive (SSD)", audio: null, isCorrect: null },
      { optionId: id(2014), position: 4, label: "D", content: "USB Flash Storage", audio: null, isCorrect: null },
    ],
  },
];

// Extra demo questions. Single/Multiple have four options each to match the A–D gestures; an Essay has, instead of
// options, its answer format and word limit (a PlantUml essay never has one).
const EXTRA_QUESTIONS = [
  ["Single", "What does CPU stand for?",
    ["Central Processing Unit", "Computer Personal Unit", "Central Program Utility", "Control Processing Unit"]],
  ["Single", "Which unit is used to measure the clock speed of a processor?",
    ["Gigahertz (GHz)", "Gigabytes (GB)", "Megapixels (MP)", "Watts (W)"]],
  ["Multiple", "Which of the following are operating systems?",
    ["Windows", "Linux", "Microsoft Word", "macOS"]],
  ["Single", "How many bits are in one byte?",
    ["4", "8", "16", "32"]],
  ["Multiple", "Which of the following are output devices?",
    ["Speaker", "Monitor", "Keyboard", "Printer"]],
  ["Single", "Which type of software is a web browser?",
    ["Application software", "System firmware", "Device driver", "Operating system kernel"]],
  ["Multiple", "Which of the following help people with visual impairments use a computer?",
    ["Screen reader", "Screen magnifier", "High-contrast theme", "Disabling the keyboard"]],
  ["Single", "Which storage device usually keeps data after the computer is turned off?",
    ["Hard disk drive", "RAM", "CPU cache", "CPU registers"]],
  ["Essay", "Explain why screen readers matter for people with visual impairments. Give one example of a task they make possible.",
    { answerFormat: "Text", maxWords: 150 }],
  ["Essay", "Write a PlantUML class diagram with a Student class and a Course class, where a student enrolls in many courses.",
    { answerFormat: "PlantUml", maxWords: null }],
];
EXTRA_QUESTIONS.forEach(([questionType, content, choices], index) => {
  const n = index + 3;
  if (questionType === "Essay") {
    QUESTIONS.push({
      attemptQuestionId: id(1000 + n), questionType, position: n, content, maxWords: choices.maxWords,
      audio: null, referenceAnswer: null, options: [], images: [], answerFormat: choices.answerFormat,
    });
    return;
  }
  QUESTIONS.push({
    attemptQuestionId: id(1000 + n),
    questionType,
    position: n,
    content,
    maxWords: null,
    audio: null,
    referenceAnswer: null,
    options: choices.map((choice, i) => ({
      optionId: id(2000 + n * 10 + i + 1), position: i + 1, label: "ABCD"[i], content: choice, audio: null, isCorrect: null,
    })),
  });
});

// A C Coding question, last on the paper (CodingAttemptController). Only the public tests are sent, as examples.
const CODING_STARTER = "#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n";
const CODING_QUESTION = {
  attemptQuestionId: id(1000 + QUESTIONS.length + 1),
  questionType: "Coding",
  position: QUESTIONS.length + 1,
  content: "Read a whole number `n`, then `n` integers. Print the sum of the integers that are **even**.\n\nNegative numbers and 0 count too.",
  maxWords: null,
  audio: null,
  referenceAnswer: null,
  options: [],
  images: [],
  answerFormat: null,
  coding: {
    languageCode: "c-gcc-9.2.0",
    starterCode: CODING_STARTER,
    starterCodes: { "c-gcc-9.2.0": CODING_STARTER },
    inputDescription: "The first line holds `n`. The second line holds `n` integers separated by spaces.",
    outputDescription: "One line with the sum of the even integers.",
    constraints: "1 <= n <= 1000; each integer is between -1000000 and 1000000.",
    cpuSeconds: 1,
    wallSeconds: 2,
    memoryKb: 65536,
    examples: [
      { input: "5\n1 2 3 4 5", expectedOutput: "6" },
      { input: "3\n7 9 11", expectedOutput: "0" },
      { input: "4\n-2 4 0 3", expectedOutput: "2" },
    ],
  },
};
QUESTIONS.push(CODING_QUESTION);
const CODE_RUN_LIMIT = 10;

/**
 * Scripted sandbox results, chosen by what the program contains (there is no compiler here):
 * `#error` → compile error at that line; `MOCK_INFRA` → sandbox failure; `for (;;)` or `while (1)` → time limit;
 * `NULL` → runtime error; `% 2` → every example passes; anything else prints nothing, so examples expecting output fail.
 */
function scriptRun(sourceCode) {
  const examples = CODING_QUESTION.coding.examples;
  const every = (result) => examples.map(() => ({ stdout: null, stderr: null, compilationOutput: null, ...result }));
  const lines = sourceCode.split("\n");
  const errorLine = lines.findIndex((line) => line.includes("#error"));
  if (errorLine >= 0) {
    const column = lines[errorLine].indexOf("#error") + 2;
    return { status: "Completed", publicResults: every({ verdict: "CompilationError",
      compilationOutput: `main.c: In function 'main':\nmain.c:${errorLine + 1}:${column}: error: #error ${lines[errorLine].split("#error")[1].trim()}\n` }) };
  }
  if (sourceCode.includes("MOCK_INFRA")) return { status: "InfrastructureFailed", publicResults: null };
  if (/for\s*\(\s*;\s*;\s*\)|while\s*\(\s*1\s*\)/.test(sourceCode)) return { status: "Completed", publicResults: every({ verdict: "TimeLimitExceeded" }) };
  if (sourceCode.includes("NULL")) return { status: "Completed", publicResults: every({ verdict: "RuntimeError", stderr: "Segmentation fault (core dumped)\n" }) };
  const solved = sourceCode.includes("% 2");
  return { status: "Completed", publicResults: examples.map((example) => {
    const stdout = solved ? `${example.expectedOutput}\n` : "";
    return { verdict: stdout.trim() === example.expectedOutput ? "Accepted" : "WrongAnswer", stdout, stderr: null, compilationOutput: null };
  }) };
}

// Exam-day flow (entry-status). The student moves through the same stages as on the real exam day:
//   checkIn → waiting for the lecturer to check them in        (NotCheckedIn, schedule Published)
//   waiting → checked in: devices, consent, waiting room        (WaitingForOpen, Present, Published)
//   open    → the lecturer opened the exam; the app starts it   (ReadyToStart, Present, Open)
//   then, once the attempt is submitted                          (Submitted, Present)
//   checked out by the lecturer (only after submitting, as the exam service requires)   (CheckedOut, CheckedOut)
// MOCK_FLOW=auto (default) moves on by itself: check-in MOCK_CHECKIN_SECONDS after the check-in screen first asks,
// opening MOCK_OPEN_SECONDS after the last consent is accepted (or MOCK_WAITING_OPEN_SECONDS after the first
// waiting read when there is nothing to accept), check-out MOCK_CHECKOUT_SECONDS after the first read once submitted. MOCK_FLOW=manual waits for the control page at /dev.
// MOCK_FLOW=open starts open, as this mock did before, to go straight to the exam.
const FLOW_MODE = ["auto", "manual", "open"].includes(process.env.MOCK_FLOW) ? process.env.MOCK_FLOW : "auto";
const CHECKIN_SECONDS = Number(process.env.MOCK_CHECKIN_SECONDS || 10);
const OPEN_SECONDS = Number(process.env.MOCK_OPEN_SECONDS || 20);
const WAITING_OPEN_SECONDS = Number(process.env.MOCK_WAITING_OPEN_SECONDS || 60);
const CHECKOUT_SECONDS = Number(process.env.MOCK_CHECKOUT_SECONDS || 15);
let flowStage = FLOW_MODE === "open" ? "open" : "checkIn"; // "checkIn" | "waiting" | "open"
let flowBase = Date.now(); // Shift times are fixed from here, so they do not move between polls.
let checkInAt = null; // When auto mode checks the student in.
let openAt = null; // When auto mode opens the exam.
let checkedOut = false; // The lecturer checked the student out (after submission only).
let checkOutAt = null; // When auto mode checks the student out.

function resetFlow() {
  flowStage = FLOW_MODE === "open" ? "open" : "checkIn";
  flowBase = Date.now();
  checkInAt = null;
  openAt = null;
  checkedOut = false;
  checkOutAt = null;
}

/** Moves the auto flow on when its time has come; called before every flow read. */
function advanceFlow() {
  if (FLOW_MODE !== "auto") return;
  const now = Date.now();
  if (flowStage === "checkIn" && checkInAt !== null && now >= checkInAt) flowStage = "waiting";
  if (flowStage === "waiting" && openAt !== null && now >= openAt) flowStage = "open";
  if (attemptStatus === "Submitted" && !checkedOut && checkOutAt !== null && now >= checkOutAt) checkedOut = true;
}

function setFlowStage(stage) {
  flowStage = stage;
  checkInAt = null;
  openAt = null;
}

// Server state (in-memory, reset on server restart or POST /dev/reset)
let emptySchedules = false;
/**
 * Simulated outage, kept across resets so state survives it. "unreachable": every API request (preflight included) has
 * its connection dropped before anything is handled. "lose-responses": the request is handled and its state change kept,
 * then the connection is dropped instead of answering, like a response lost on the way back. /dev stays reachable.
 */
const NETWORK_MODES = ["online", "unreachable", "lose-responses"];
let networkMode = "online";
let attemptId = randomUUID(); // New each start, so answers kept on this computer from an earlier run never meet a reset server under the same attempt.
let attemptStatus = "Active"; // "Active" | "Submitted"
let attemptDeadline = Date.now() + 60 * 60 * 1000; // 60 minutes
let attemptStartedAt = Date.now() - 60 * 1000;
let answers = new Map(); // questionId -> { kind, selectedOptionIds, text, revision, lastOperationId, serverSavedAt }
let operations = new Map(); // operationId -> { operationType, revision, processedAt, payload }
// submissionId -> { questionId, operationId, revision, createdAt, result }. A run reads Pending, then Running, then its result.
let codingJobs = new Map();
let receipt = null;
// Activity and camera recording consent: see consent.mjs, created below once the attempt state exists.
// Gesture configuration (GestureConfigurationsController). On by default with one binding per gesture the desktop
// recognises; start the server with MOCK_GESTURES_ENABLED=false for the backend's seed (off, no bindings).
// POST /dev/gestures saves a new version, as an Admin would; the next desktop sign-in must update to it.
let gesturesEnabled = process.env.MOCK_GESTURES_ENABLED !== "false";
let gestureVersion = gesturesEnabled ? 2 : 1;
const GESTURE_BINDINGS = [
  ["OPEN_PALM", "NEXT_ITEM"],
  ["CLOSED_FIST", "PREVIOUS_ITEM"],
  ["ONE_FINGER", "TOGGLE_OPTION_A"],
  ["TWO_FINGERS", "TOGGLE_OPTION_B"],
  ["THUMB_UP", "TOGGLE_OPTION_C"],
  ["THUMB_DOWN", "TOGGLE_OPTION_D"],
].map(([gestureCode, actionCode], index) => ({
  bindingId: `9b000000-0000-4000-8000-00000000000${index + 1}`,
  gestureCode,
  actionCode,
  isEnabled: true,
}));
// Face sign-in mock state (POST /dev/face switches scenario).
const FACE_SCENARIOS = ["match", "no-match", "not-clear", "rate-limited", "busy", "unavailable", "expired-ticket", "slow"];
let faceScenario = process.env.MOCK_FACE_SCENARIO || "match";
const faceTickets = new Map();
/** "busy" refuses this many match requests, then answers normally, like a server with a full exam room signing in. */
const FACE_BUSY_REFUSALS = 3;
let faceBusyLeft = FACE_BUSY_REFUSALS;

// The student's own keyboard shortcuts (MyShortcutsController), as the web's personal shortcuts screen saves them.
// MOCK_SHORTCUTS=none starts with none; POST /dev/shortcuts switches them on or off.
let shortcutsEnabled = process.env.MOCK_SHORTCUTS !== "none";
const USER_SHORTCUTS = [
  ["NEXT_QUESTION", "Alt+KeyN"],
  ["PREVIOUS_QUESTION", "Alt+KeyP"],
  ["TOGGLE_OPTION_A", "Alt+Digit1"],
  ["TOGGLE_OPTION_B", "Alt+Digit2"],
  ["TOGGLE_OPTION_C", "Alt+Digit3"],
  ["TOGGLE_OPTION_D", "Alt+Digit4"],
  ["READ_FOCUSED_CONTENT", "Alt+KeyR"],
  ["TOGGLE_AUDIO_PLAYBACK", "Alt+KeyA"],
].map(([actionCode, keyCombination], index) => ({
  shortcutId: `9c000000-0000-4000-8000-00000000000${index + 1}`,
  actionCode,
  keyCombination,
  isEnabled: true,
  createdAt: "2026-11-20T00:00:00+00:00",
  updatedAt: "2026-11-20T00:00:00+00:00",
  eTag: `"shortcut-${index + 1}-1"`,
}));
// Like the real service, no attempt exists until POST .../attempt creates it.
let attemptStarted = false;
const consent = createConsentMock({
  base: BASE, scheduleId: SCHEDULE_ID, ok, fail, iso, parseJson,
  attemptStarted: () => attemptStarted,
  // The student finished the devices and accepted the last notice: open the exam a little later, so the waiting room shows.
  onAllAccepted: () => {
    if (FLOW_MODE === "auto" && flowStage === "waiting" && openAt === null) openAt = Date.now() + OPEN_SECONDS * 1000;
  },
});

// Activity logging upload: sessions and event batches, checked like the real service (activity.mjs).
const activity = createActivityMock({
  base: BASE, ok, fail, parseJson, iso,
  attempt: () => ({
    attemptId, started: attemptStarted, startedAt: attemptStartedAt,
    captureEndAt: receipt?.submittedAt ? Math.min(Date.parse(receipt.submittedAt), attemptDeadline) : attemptDeadline,
    questionIds: attemptStarted ? buildAttemptSnapshot().questions.map((q) => q.attemptQuestionId) : [],
  }),
  loggingAccepted: () => { const v = consent.view().activity; return v.needed && v.accepted; },
});

// Live monitoring heartbeat: Last seen for the Examiner's Live Monitoring (monitoring.mjs).
const monitoring = createMonitoringMock({
  base: BASE, ok, fail, parseJson, iso,
  attempt: () => ({ attemptId, started: attemptStarted, active: attemptStarted && attemptStatus === "Active" && Date.now() < attemptDeadline }),
});

// Proctoring camera recording: sessions, segment upload and verification (recording.mjs).
const recording = createRecordingMock({
  base: BASE, sendJson, ok, fail, parseJson, iso,
  attempt: () => ({
    attemptId, started: attemptStarted, active: attemptStarted && attemptStatus === "Active" && Date.now() < attemptDeadline,
    deadlineAt: attemptDeadline, submittedAt: receipt?.submittedAt ? Date.parse(receipt.submittedAt) : null,
  }),
  recordingConsent: () => consent.view().recording,
});

function resetState() {
  resetFlow();
  consent.reset();
  activity.reset();
  monitoring.reset();
  recording.reset();
  attemptStarted = false;
  emptySchedules = false;
  attemptId = randomUUID();
  attemptStatus = "Active";
  attemptDeadline = Date.now() + 60 * 60 * 1000;
  attemptStartedAt = Date.now() - 60 * 1000;
  answers.clear();
  operations.clear();
  codingJobs.clear();
  receipt = null;
}

/** A run as the student polls it: queued, running, then its scripted result. */
function codingJobView(submissionId, job) {
  const elapsed = Date.now() - job.createdAt;
  const status = elapsed < 700 ? "Pending" : elapsed < 1500 ? "Running" : job.result.status;
  return { submissionId, status, publicResults: status === "Completed" ? job.result.publicResults : null };
}

/**
 * A saved answer as the exam service stores it: a Coding answer keeps its program and runtime, and no selection; an
 * Essay keeps its text exactly as sent (`""` included), and no selection.
 */
function storedAnswer(answer, revision, operationId, savedAt) {
  const coding = answer.kind === "Coding";
  const essay = answer.kind === "Essay";
  return {
    kind: answer.kind,
    selectedOptionIds: coding || essay ? null : answer.selectedOptionIds ? [...answer.selectedOptionIds].sort() : [],
    text: essay ? answer.text : null,
    ...(coding ? { sourceCode: answer.sourceCode, languageCode: answer.languageCode } : {}),
    revision,
    lastOperationId: operationId,
    serverSavedAt: savedAt,
  };
}

/** The exam service's Coding answer rule: a program of at most 16,384 characters in a runtime the question allows. */
function invalidCodingAnswer(questionId, answer) {
  if (answer?.kind !== "Coding") return null;
  if (questionId !== CODING_QUESTION.attemptQuestionId) return "Answer kind does not match the question type.";
  if (typeof answer.sourceCode !== "string" || answer.sourceCode.length > 16384 || answer.sourceCode.includes("\0")) return "Invalid Coding answer.";
  if (!Object.hasOwn(CODING_QUESTION.coding.starterCodes, answer.languageCode)) return "This runtime is not allowed for the question.";
  return null;
}

/** The exam service's Essay answer rule: a non-null text of at most 100,000 characters, with no options or program. */
function invalidEssayAnswer(questionId, answer) {
  if (answer?.kind !== "Essay") return null;
  if (QUESTIONS.find((q) => q.attemptQuestionId === questionId)?.questionType !== "Essay") return "Answer kind does not match the question type.";
  if (typeof answer.text !== "string" || answer.text.length > 100000
    || answer.selectedOptionIds != null || answer.sourceCode != null || answer.languageCode != null) return "Invalid Essay answer.";
  return null;
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  });
  res.end(JSON.stringify(payload));
}

function ok(res, data, message = "Request processed successfully") {
  sendJson(res, 200, { success: true, message, data, errors: null });
}

function fail(res, statusCode, message, errors = null) {
  sendJson(res, statusCode, { success: false, message, data: null, errors: errors ? (Array.isArray(errors) ? errors : [errors]) : null });
}

function parseJson(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => { raw += chunk; });
    req.on("end", () => {
      if (!raw.trim()) { resolve({}); return; }
      try { resolve(JSON.parse(raw)); } catch (err) { reject(err); }
    });
    req.on("error", reject);
  });
}

function buildAttemptSnapshot() {
  const remaining = Math.max(0, Math.floor((attemptDeadline - Date.now()) / 1000));
  const savedAnswers = Array.from(answers.entries()).map(([questionId, a]) => ({
    attemptQuestionId: questionId,
    answer: {
      kind: a.kind,
      selectedOptionIds: a.selectedOptionIds ?? null,
      text: a.text ?? null,
      ...(a.kind === "Coding" ? { sourceCode: a.sourceCode, languageCode: a.languageCode } : {}),
    },
    revision: a.revision,
    lastOperationId: a.lastOperationId,
    serverSavedAt: a.serverSavedAt,
  }));

  return {
    attemptId,
    enrollmentId: ENROLLMENT_ID,
    examScheduleId: SCHEDULE_ID,
    examPaperId: PAPER_ID,
    paperVersion: 1,
    status: attemptStatus,
    startedAt: iso(attemptStartedAt),
    deadlineAt: iso(attemptDeadline),
    serverNow: iso(),
    remainingSeconds: remaining,
    durationMinutes: 60,
    extraTimeMinutes: 0,
    snapshotVersion: 1,
    questions: withAudioLinks(QUESTIONS),
    answers: savedAnswers,
    receipt,
  };
}

// Recorded audio for question 1 and its option A, spoken by Windows speech (fixtures/backend-mock/audio). Like the
// exam service's storage links, each read hands out links that expire 10 minutes later. Main downloads them (plain
// HTTP is accepted only from VITE_DEV_HTTP_API_HOSTS); the exam window's policy blocks this path, as it blocks storage.
const AUDIO_CLIPS = { [id(1001)]: "question-1.wav", [`${id(1001)}/${id(2001)}`]: "question-1-option-a.wav" };
const AUDIO_FILES = new Set(Object.values(AUDIO_CLIPS));
function withAudioLinks(questions) {
  const expiresAt = iso(Date.now() + 10 * 60 * 1000);
  const link = (key) => AUDIO_CLIPS[key] ? { url: `http://127.0.0.1:${PORT}/media/audio/${AUDIO_CLIPS[key]}?expires=${Date.parse(expiresAt)}`, expiresAt } : null;
  return questions.map((q) => ({
    ...q,
    audio: q.audio ?? link(q.attemptQuestionId),
    options: q.options.map((o) => ({ ...o, audio: o.audio ?? link(`${q.attemptQuestionId}/${o.optionId}`) })),
  }));
}

/** Entry status for the current exam-day stage (ExamEntryController). Arms the auto-flow timers as screens ask. */
function entryStatusView() {
  advanceFlow();
  const base = { examScheduleId: SCHEDULE_ID, enrollmentId: ENROLLMENT_ID, serverTime: iso() };
  if (attemptStatus === "Submitted" && checkedOut) {
    return { ...base, state: "CheckedOut", canEnterWaitingRoom: false, canStartExam: false, scheduleStatus: "Open",
      attendanceStatus: "CheckedOut", openedAt: iso(flowBase), attemptId: null,
      messageCode: "EXAM_CHECKED_OUT", announcementText: "You have completed check-out from the exam room." };
  }
  if (attemptStatus === "Submitted") {
    if (FLOW_MODE === "auto" && checkOutAt === null) checkOutAt = Date.now() + CHECKOUT_SECONDS * 1000;
    return { ...base, state: "Submitted", canEnterWaitingRoom: false, canStartExam: false, scheduleStatus: "Open",
      attendanceStatus: "Present", openedAt: iso(flowBase), attemptId: null,
      messageCode: "EXAM_SUBMITTED", announcementText: "You have submitted. Please wait for your lecturer to check you out." };
  }
  if (flowStage === "checkIn") {
    if (FLOW_MODE === "auto" && checkInAt === null) checkInAt = Date.now() + CHECKIN_SECONDS * 1000;
    return { ...base, state: "NotCheckedIn", canEnterWaitingRoom: false, canStartExam: false, scheduleStatus: "Published",
      attendanceStatus: "NotCheckedIn", openedAt: null, attemptId: null,
      messageCode: "EXAM_CHECK_IN_REQUIRED", announcementText: "Please wait for the lecturer to check you in." };
  }
  if (flowStage === "waiting") {
    // With nothing left to accept there is no consent to wait for: open a while after the first waiting read.
    if (FLOW_MODE === "auto" && openAt === null && consent.allAccepted()) openAt = Date.now() + WAITING_OPEN_SECONDS * 1000;
    return { ...base, state: "WaitingForOpen", canEnterWaitingRoom: true, canStartExam: false, scheduleStatus: "Published",
      attendanceStatus: "Present", openedAt: null, attemptId: null,
      messageCode: "EXAM_WAITING_FOR_OPEN", announcementText: "You are checked in. Please wait for your lecturer to open the exam." };
  }
  const inProgress = attemptStarted && attemptStatus === "Active";
  return { ...base, state: inProgress ? "InProgress" : "ReadyToStart", canEnterWaitingRoom: true, canStartExam: true,
    scheduleStatus: "Open", attendanceStatus: "Present", openedAt: iso(openAt ?? flowBase),
    attemptId: inProgress ? attemptId : null,
    messageCode: inProgress ? "EXAM_IN_PROGRESS" : "EXAM_READY_TO_START",
    announcementText: inProgress ? "Your exam is in progress." : "The exam is open." };
}

function flowView() {
  const seconds = (at) => (at === null ? null : Math.max(0, Math.ceil((at - Date.now()) / 1000)));
  return { mode: FLOW_MODE, stage: flowStage, checkInInSeconds: seconds(checkInAt), openInSeconds: seconds(openAt),
    checkedOut, checkOutInSeconds: checkedOut ? null : seconds(checkOutAt), consent: consent.view(), attemptStarted, attemptStatus, attemptId, networkMode };
}

const scenarioOptions = (kind) => Object.entries(CONSENT_SCENARIOS).filter(([, s]) => s.kinds.includes(kind))
  .map(([name, s]) => `<option value="${name}">${name}: ${s.label}</option>`).join("");

/** A small control page to move the exam day on by hand, as the lecturer would. */
function devPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Mock exam day</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem}
button{font:inherit;padding:.5rem 1rem;margin:.25rem .25rem .25rem 0;cursor:pointer}pre{background:#f4f4f5;padding:1rem;border-radius:.5rem}</style>
</head><body><h1>Mock exam day</h1>
<p>Sign in with any email and password (password <code>sai-mat-khau</code> is refused; email <code>doi-mat-khau</code> must change the password). Each sign-in starts the exam day again.</p>
<h2>Lecturer</h2>
<p><button data-stage="checkIn">Not checked in</button><button data-stage="waiting">Check the student in</button><button data-stage="open">Open the exam</button><button data-stage="checkOut">Check the student out</button><button data-stage="reset">Reset everything</button></p>
<p>Check-out works only once the attempt is submitted, as on the exam service. <span id="flow-error" role="alert"></span></p>
<h2>Network</h2>
<p>Simulates an outage without restarting the server, so the attempt and its answers survive it.</p>
<p><button data-network="online">Online</button><button data-network="unreachable">Unreachable</button><button data-network="lose-responses">Lose responses</button></p>
<h2>Other cases</h2>
<p><button data-hook="empty">Toggle no exams</button><button data-hook="gestures">New gesture settings</button></p>
<h2>Face sign-in</h2>
<p>Scenario for <code>POST /auth/face/match</code> and <code>POST /auth/face/confirm</code>.</p>
<p>${FACE_SCENARIOS.map((s) => `<button data-face="${s}">${s}</button>`).join("")} <span id="face-saved" role="status"></span></p>
<h2>Consent screens</h2>
<p>Pick what each notice does, then sign in again (or reach the screen) to see it. The pick stays across sign-ins.</p>
<form id="consent">
<p><label>Activity record<br><select name="activity">${scenarioOptions("activity")}</select></label></p>
<p><label>Camera recording<br><select name="recording">${scenarioOptions("recording")}</select></label></p>
<p><label>Camera stops working<br><select name="cameraPolicy">${CAMERA_POLICIES.map((p) => `<option>${p}</option>`).join("")}</select></label></p>
<p><label>Answer consent requests after<br><select name="delayMs"><option value="0">no delay</option><option value="1500">1.5 s</option><option value="4000">4 s</option><option value="10000">10 s</option></select></label></p>
<p><button type="submit">Save consent scenarios</button> <span id="saved" role="status"></span></p>
</form>
<pre id="state" aria-live="polite"></pre>
<script>
const show = (d) => { document.getElementById("state").textContent = JSON.stringify(d, null, 2); };
const refresh = () => fetch("/dev/flow").then(r => r.json()).then(r => show(r.data));
document.querySelectorAll("[data-stage]").forEach(b => b.onclick = () =>
  fetch("/dev/flow", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stage: b.dataset.stage }) })
    .then(r => r.json()).then(r => { document.getElementById("flow-error").textContent = r.success === false ? r.message : ""; refresh(); }));
document.querySelectorAll("[data-network]").forEach(b => b.onclick = () =>
  fetch("/dev/network", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: b.dataset.network }) }).then(refresh));
document.querySelectorAll("[data-hook]").forEach(b => b.onclick = () => fetch("/dev/" + b.dataset.hook, { method: "POST" }).then(refresh));
document.querySelectorAll("[data-face]").forEach(b => b.onclick = () =>
  fetch("/dev/face", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scenario: b.dataset.face }) })
    .then(r => r.json()).then(r => { document.getElementById("face-saved").textContent = r.message || ""; refresh(); }));
const form = document.getElementById("consent");
fetch("/dev/flow").then(r => r.json()).then(r => {
  const c = r.data.consent;
  form.activity.value = c.scenario.activity; form.recording.value = c.scenario.recording;
  form.cameraPolicy.value = c.cameraPolicy; form.delayMs.value = String(c.delayMs);
});
form.onsubmit = (e) => {
  e.preventDefault();
  const body = { activity: form.activity.value, recording: form.recording.value, cameraPolicy: form.cameraPolicy.value, delayMs: Number(form.delayMs.value) };
  fetch("/dev/consent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then(r => r.json()).then(r => { document.getElementById("saved").textContent = r.message; refresh(); });
};
refresh(); setInterval(refresh, 1000);
</script></body></html>`;
}

const server = createServer(async (req, res) => {
  const devRoute = /^\/dev(\/|$)/.test(new URL(req.url, "http://127.0.0.1").pathname);
  if (networkMode === "unreachable" && !devRoute) {
    req.socket.destroy();
    return;
  }
  if (networkMode === "lose-responses" && !devRoute && req.method !== "OPTIONS") {
    // Handled as usual, but nothing reaches the client.
    res.writeHead = () => res;
    res.end = () => { req.socket.destroy(); return res; };
  }

  // CORS Preflight
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    });
    res.end();
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host || "127.0.0.1"}`);
  const pathname = url.pathname.replace(/\/+$/, "") || "/";
  const method = req.method.toUpperCase();

  try {
    // ------------------------------------------------------------------------
    // 0. Health Check
    // ------------------------------------------------------------------------
    // The examiner's shift image, behind a link that expires like the exam service's storage links.
    if (pathname === "/media/images/shift.png" && method === "GET") {
      if (!(Number(url.searchParams.get("expires")) > Date.now())) {
        res.writeHead(403);
        res.end();
        return;
      }
      const bytes = await readFile(new URL("./images/shift.png", import.meta.url));
      res.writeHead(200, { "Content-Type": "image/png", "Content-Length": bytes.length, "Cache-Control": "no-store" });
      res.end(bytes);
      return;
    }
    const mediaMatch = pathname.match(/^\/media\/audio\/([a-z0-9-]+\.wav)$/);
    if (mediaMatch && method === "GET") {
      const expires = Number(url.searchParams.get("expires"));
      if (!AUDIO_FILES.has(mediaMatch[1]) || !(expires > Date.now())) {
        res.writeHead(403, { "Access-Control-Allow-Origin": "*" });
        res.end();
        return;
      }
      const bytes = await readFile(new URL(`./audio/${mediaMatch[1]}`, import.meta.url));
      res.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": bytes.length, "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" });
      res.end(bytes);
      return;
    }
    if (pathname === "/health" && method === "GET") {
      ok(res, { status: "healthy", timestamp: iso() }, "Service healthy");
      return;
    }

    // ------------------------------------------------------------------------
    // Dev Control Hooks
    // ------------------------------------------------------------------------
    if (pathname === "/dev/reset" && method === "POST") {
      resetState();
      ok(res, { reset: true, attemptId }, "Mock state reset to initial");
      return;
    }
    if (pathname === "/dev" && method === "GET") {
      advanceFlow();
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(devPage());
      return;
    }
    if (pathname === "/dev/flow" && method === "GET") {
      advanceFlow();
      ok(res, flowView());
      return;
    }
    if (pathname === "/dev/flow" && method === "POST") {
      const body = await parseJson(req);
      if (body.stage === "reset") {
        resetState();
      } else if (body.stage === "checkOut") {
        // As CheckOutAsync on the exam service: the attempt must be submitted first.
        if (attemptStatus !== "Submitted") {
          fail(res, 409, "The attempt must be submitted before check-out.");
          return;
        }
        checkedOut = true;
        checkOutAt = null;
      } else if (!["checkIn", "waiting", "open"].includes(body.stage)) {
        fail(res, 400, "stage must be checkIn, waiting, open, checkOut or reset");
        return;
      } else {
        setFlowStage(body.stage);
      }
      ok(res, flowView(), `Exam-day stage: ${flowStage}`);
      return;
    }
    if (pathname === "/dev/network" && method === "POST") {
      const body = await parseJson(req);
      const mode = body.mode ?? (networkMode === "online" ? "unreachable" : "online");
      if (!NETWORK_MODES.includes(mode)) {
        fail(res, 400, `mode must be ${NETWORK_MODES.join(", ")}`);
        return;
      }
      networkMode = mode;
      console.log(`[MockBackend] Network: ${networkMode}`);
      ok(res, { networkMode }, `Network: ${networkMode}`);
      return;
    }
    if (pathname === "/dev/empty" && method === "POST") {
      emptySchedules = !emptySchedules;
      ok(res, { emptySchedules }, `Mock schedules toggled (empty: ${emptySchedules})`);
      return;
    }
    if (pathname === "/dev/gestures" && method === "POST") {
      const body = await parseJson(req);
      gesturesEnabled = typeof body.enabled === "boolean" ? body.enabled : !gesturesEnabled;
      gestureVersion += 1;
      ok(res, { gesturesEnabled, version: gestureVersion }, `Gesture configuration version ${gestureVersion} saved`);
      return;
    }

    if (pathname === "/dev/shortcuts" && method === "POST") {
      const body = await parseJson(req);
      shortcutsEnabled = typeof body.enabled === "boolean" ? body.enabled : !shortcutsEnabled;
      ok(res, { shortcutsEnabled }, `Student shortcuts ${shortcutsEnabled ? "on" : "off"}; the next sign-in reads them`);
      return;
    }

    if (pathname === "/dev/face" && method === "POST") {
      const body = await parseJson(req);
      if (FACE_SCENARIOS.includes(body.scenario)) faceScenario = body.scenario;
      faceTickets.clear();
      faceBusyLeft = FACE_BUSY_REFUSALS;
      ok(res, { faceScenario }, `Face sign-in scenario set to ${faceScenario}`);
      return;
    }

    if (pathname === "/dev/activity" && method === "POST") {
      const body = await parseJson(req);
      const on = consent.toggle("activity", body.enabled);
      ok(res, consent.view(), `Activity logging ${on ? "enabled" : "disabled"}`);
      return;
    }
    if (pathname === "/dev/recording" && method === "POST") {
      const body = await parseJson(req);
      const on = consent.toggle("recording", body.required);
      ok(res, consent.view(), `Camera recording ${on ? "required" : "not required"}`);
      return;
    }
    if (await consent.handle(req, res, pathname, method)) return;
    if (await activity.handle(req, res, pathname, method)) return;
    if (await monitoring.handle(req, res, pathname, method)) return;
    if (await recording.handle(req, res, pathname, method)) return;
    if (pathname === "/dev/extend" && method === "POST") {
      const body = await parseJson(req);
      const minutes = Number(body.minutes || 10);
      attemptDeadline += minutes * 60 * 1000;
      ok(res, { newDeadline: iso(attemptDeadline) }, `Extended by ${minutes} minutes`);
      return;
    }

    // ------------------------------------------------------------------------
    // 1. Auth Flow
    // ------------------------------------------------------------------------
    if (pathname === `${BASE}/auth/login` && method === "POST") {
      const body = await parseJson(req);
      if (!body.identifier || !body.password) {
        fail(res, 400, "Validation failed", ["Identifier and password are required"]);
        return;
      }
      if (body.password === "sai-mat-khau") {
        fail(res, 401, "Invalid email or password");
        return;
      }
      const isMustChange = body.identifier === "doi-mat-khau";
      // Each sign-in walks the exam day again, unless an exam is already under way (resume).
      if (!attemptStarted && !isMustChange) {
        resetFlow();
        consent.reset();
      }
      ok(res, {
        mustChangePassword: isMustChange,
        role: "Student",
        universityId: UNIVERSITY_ID,
        accessToken: `mock-jwt-${randomUUID()}`,
        refreshToken: `mock-refresh-${randomUUID()}`,
        accessTokenExpiresAt: iso(Date.now() + 3600 * 1000),
      }, "Login successful");
      return;
    }

    if (pathname === `${BASE}/auth/face/match` && method === "POST") {
      // Drain the multipart request body without saving or logging frames.
      for await (const _chunk of req) { /* discard */ }
      if (faceScenario === "slow") await new Promise((resolve) => setTimeout(resolve, 2500));
      if (faceScenario === "unavailable") {
        fail(res, 503, "Face sign-in is unavailable", ["FACE_UNAVAILABLE"]);
        return;
      }
      if (faceScenario === "rate-limited" || (faceScenario === "busy" && faceBusyLeft-- > 0)) {
        fail(res, 429, "Too many attempts", ["FACE_RATE_LIMITED"]);
        return;
      }
      if (faceScenario === "not-clear") {
        fail(res, 422, "Face was not clear enough", ["FACE_NOT_CLEAR"]);
        return;
      }
      if (faceScenario === "no-match") {
        fail(res, 401, "No matching student", ["FACE_NO_MATCH"]);
        return;
      }
      const ticket = randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", "");
      const expiresAt = iso(Date.now() + 60_000);
      faceTickets.set(ticket, { expiresAt: faceScenario === "expired-ticket" ? Date.now() - 1000 : Date.now() + 60_000 });
      ok(res, {
        ticket,
        expiresAt,
        displayName: "Dinh Van Noi",
        universityName: "FPT University",
        userCode: "se190001",
      }, "Face matched");
      return;
    }

    if (pathname === `${BASE}/auth/face/confirm` && method === "POST") {
      const body = await parseJson(req);
      if (faceScenario === "unavailable") {
        fail(res, 503, "Face sign-in is unavailable", ["FACE_UNAVAILABLE"]);
        return;
      }
      const record = body.ticket ? faceTickets.get(body.ticket) : null;
      faceTickets.delete(body.ticket);
      if (!record || record.expiresAt <= Date.now()) {
        fail(res, 401, "Face ticket invalid or expired", ["FACE_TICKET_INVALID"]);
        return;
      }
      if (!attemptStarted) {
        resetFlow();
        consent.reset();
      }
      ok(res, {
        mustChangePassword: false,
        role: "Student",
        universityId: UNIVERSITY_ID,
        accessToken: `mock-jwt-${randomUUID()}`,
        refreshToken: `mock-refresh-${randomUUID()}`,
        accessTokenExpiresAt: iso(Date.now() + 3600 * 1000),
      }, "Login successful");
      return;
    }

    if (pathname === `${BASE}/auth/refresh-token` && method === "POST") {
      const body = await parseJson(req);
      if (!body.refreshToken) {
        fail(res, 400, "Refresh token required");
        return;
      }
      ok(res, {
        mustChangePassword: false,
        role: "Student",
        universityId: UNIVERSITY_ID,
        accessToken: `mock-jwt-refreshed-${randomUUID()}`,
        refreshToken: `mock-refresh-refreshed-${randomUUID()}`,
        accessTokenExpiresAt: iso(Date.now() + 3600 * 1000),
      }, "Token refreshed successfully");
      return;
    }

    if (pathname === `${BASE}/auth/me` && method === "GET") {
      ok(res, {
        universityId: UNIVERSITY_ID,
        userId: USER_ID,
        userCode: "SE1234",
        fullName: "Dinh Van Noi",
        email: "student1@learnable.edu.vn",
        mustChangePassword: false,
        role: "Student",
      });
      return;
    }

    if (pathname === `${BASE}/auth/change-password` && method === "POST") {
      const body = await parseJson(req);
      if (!body.newPassword || body.newPassword.length < 8) {
        fail(res, 400, "Password must be at least 8 characters");
        return;
      }
      ok(res, null, "Password changed. Sign in again.");
      return;
    }

    if (pathname === `${BASE}/auth/logout` && method === "POST") {
      ok(res, null, "Logout successful");
      return;
    }

    // ------------------------------------------------------------------------
    // 2. Accessibility Preferences & Gestures
    // ------------------------------------------------------------------------
    if ((pathname === `${BASE}/StudentProfiles/me/preferences` || pathname === `${BASE}/studentprofiles/me/preferences`) && method === "GET") {
      ok(res, {
        voiceCode: null,
        speechRate: 1.0,
        fontSize: 16,
        zoomPercent: 100,
        contrastTheme: "Default",
        preferredInputMethod: "Keyboard",
        audioFeedbackEnabled: true,
      });
      return;
    }

    if (pathname === `${BASE}/me/shortcuts` && method === "GET") {
      ok(res, shortcutsEnabled ? USER_SHORTCUTS : []);
      return;
    }

    if (pathname === `${BASE}/gesture-configurations/current` && method === "GET") {
      ok(res, {
        settingId: `9a000000-0000-4000-8000-${String(gestureVersion).padStart(12, "0")}`,
        version: gestureVersion,
        isEnabled: gesturesEnabled,
        preferredHand: "Either",
        // 0.7 like the desktop's built-in settings; the seed's 0.85 misses some poses on ordinary webcams.
        confidenceThreshold: gesturesEnabled ? 0.7 : 0.85,
        holdDurationMs: 500,
        cooldownMs: 1000,
        requireRelease: true,
        updatedAt: "2026-11-08T00:00:00+00:00",
        bindings: gesturesEnabled ? GESTURE_BINDINGS : [],
      });
      return;
    }

    // ------------------------------------------------------------------------
    // 3. Schedule Discovery
    // ------------------------------------------------------------------------
    if (pathname === `${BASE}/me/exam-schedules` && method === "GET") {
      if (emptySchedules) {
        ok(res, {
          items: [],
          pageNumber: 1,
          pageSize: 20,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        });
        return;
      }

      advanceFlow();
      const open = flowStage === "open";
      ok(res, {
        items: [
          {
            schedule: {
              examScheduleId: SCHEDULE_ID,
              examSubjectId: id(501),
              examShiftId: id(502),
              examRoomId: id(503),
              examName: "Final Exam - Computer Science & Programming",
              roomName: "BE-301",
              startsAt: iso(flowBase + 15 * 60 * 1000),
              endsAt: iso(flowBase + 105 * 60 * 1000),
              entryOpensAt: iso(flowBase - 15 * 60 * 1000),
              entryClosesAt: iso(flowBase + 35 * 60 * 1000),
              openedAt: open ? iso() : null,
              openedBy: open ? id(504) : null,
              closedAt: null,
              invigilationSlotId: null,
              status: open ? "Open" : "Published",
            },
            seatCode: "A-01",
            invigilatorRole: null,
            hasShiftImage: true,
          },
        ],
        pageNumber: 1,
        pageSize: 20,
        totalCount: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      });
      return;
    }

    // ------------------------------------------------------------------------
    // 4. Entry Status
    // ------------------------------------------------------------------------
    const entryMatch = pathname.match(new RegExp(`^${BASE}/me/exam-schedules/([^/]+)/entry-status$`));
    if (entryMatch && method === "GET") {
      const scheduleIdParam = entryMatch[1];
      if (emptySchedules && scheduleIdParam !== SCHEDULE_ID) {
        fail(res, 404, "Exam schedule not found.");
        return;
      }
      ok(res, entryStatusView());
      return;
    }

    // 4a. Shift image (MyExamSchedulesController): a signed link, valid 10 minutes, for the student's own schedule.
    const shiftImageMatch = pathname.match(new RegExp(`^${BASE}/me/exam-schedules/([^/]+)/shift-image$`));
    if (shiftImageMatch && method === "GET") {
      if (shiftImageMatch[1].toLowerCase() !== SCHEDULE_ID.toLowerCase()) {
        fail(res, 404, "Shift image not found.");
        return;
      }
      const expiresAt = Date.now() + 10 * 60 * 1000;
      ok(res, { url: `http://127.0.0.1:${PORT}/media/images/shift.png?expires=${expiresAt}`, expiresAt: iso(expiresAt) });
      return;
    }

    // 4b. Activity and camera recording consent are answered by consent.handle() above (consent.mjs).

    // ------------------------------------------------------------------------
    // 5. Attempt Start / Lookup from Schedule
    // ------------------------------------------------------------------------
    const schedAttemptMatch = pathname.match(new RegExp(`^${BASE}/me/exam-schedules/([^/]+)/attempt$`));
    if (schedAttemptMatch && method === "GET") {
      if (!attemptStarted) {
        fail(res, 404, "Attempt not found");
        return;
      }
      ok(res, buildAttemptSnapshot(), "Attempt found");
      return;
    }
    if (schedAttemptMatch && method === "POST") {
      advanceFlow();
      if (!attemptStarted && flowStage !== "open") {
        fail(res, 409, "The exam has not been opened yet.", "EXAM_NOT_OPEN");
        return;
      }
      const refusal = attemptStarted ? null : consent.startRefusal();
      if (refusal) {
        fail(res, 409, `Accept the ${refusal.kind} policy before starting the exam.`, refusal.code);
        return;
      }
      attemptStarted = true;
      ok(res, buildAttemptSnapshot(), "Attempt created");
      return;
    }

    // ------------------------------------------------------------------------
    // 6. Direct Attempt Snapshot
    // ------------------------------------------------------------------------
    const attemptMatch = pathname.match(new RegExp(`^${BASE}/exam-attempts/([^/]+)$`));
    if (attemptMatch && method === "GET") {
      const reqAttemptId = attemptMatch[1];
      if (!attemptStarted || reqAttemptId !== attemptId) {
        fail(res, 404, "Attempt not found");
        return;
      }
      ok(res, buildAttemptSnapshot());
      return;
    }

    // ------------------------------------------------------------------------
    // 7. Save Answer (Autosave with Revisions)
    // ------------------------------------------------------------------------
    const saveAnswerMatch = pathname.match(new RegExp(`^${BASE}/exam-attempts/([^/]+)/answers/([^/]+)$`));
    if (saveAnswerMatch && method === "PUT") {
      const [, reqAttemptId, questionId] = saveAnswerMatch;
      if (reqAttemptId !== attemptId) {
        fail(res, 404, "Attempt not found");
        return;
      }
      if (attemptStatus !== "Active") {
        fail(res, 409, "Attempt already finalized");
        return;
      }

      const body = await parseJson(req);
      const savedAt = iso();
      const invalid = invalidCodingAnswer(questionId, body.answer) ?? invalidEssayAnswer(questionId, body.answer);
      if (invalid) {
        fail(res, 400, invalid, "INVALID_ANSWER");
        return;
      }

      // Store answer
      answers.set(questionId, storedAnswer(body.answer, body.revision, body.operationId, savedAt));

      // Track operation
      operations.set(body.operationId, {
        operationType: "SaveAnswer",
        revision: body.revision,
        processedAt: savedAt,
        payload: JSON.stringify(body),
      });

      ok(res, {
        attemptId,
        attemptQuestionId: questionId,
        operationId: body.operationId,
        acceptedRevision: body.revision,
        serverSavedAt: savedAt,
        serverNow: iso(),
        deadlineAt: iso(attemptDeadline),
        status: attemptStatus,
      }, "Answer saved successfully");
      return;
    }

    // ------------------------------------------------------------------------
    // 8. Operation Status Poll
    // ------------------------------------------------------------------------
    const opStatusMatch = pathname.match(new RegExp(`^${BASE}/exam-attempts/([^/]+)/operations/status$`));
    if (opStatusMatch && method === "POST") {
      const reqAttemptId = opStatusMatch[1];
      if (reqAttemptId !== attemptId) {
        fail(res, 404, "Attempt not found");
        return;
      }
      const body = await parseJson(req);
      const opList = (body.operationIds || []).map((opId) => {
        const op = operations.get(opId);
        return {
          operationId: opId,
          found: Boolean(op),
          operationType: op ? op.operationType : null,
          acceptedRevision: op ? op.revision : null,
          processedAt: op ? op.processedAt : null,
        };
      });

      ok(res, {
        attemptId,
        serverNow: iso(),
        operations: opList,
      });
      return;
    }

    // ------------------------------------------------------------------------
    // 9. Submit Attempt
    // ------------------------------------------------------------------------
    const submitMatch = pathname.match(new RegExp(`^${BASE}/exam-attempts/([^/]+)/submit$`));
    if (submitMatch && method === "POST") {
      const reqAttemptId = submitMatch[1];
      if (reqAttemptId !== attemptId) {
        fail(res, 404, "Attempt not found");
        return;
      }

      const body = await parseJson(req);
      const submittedAt = iso();

      // Apply any final answers
      if (Array.isArray(body.finalAnswers)) {
        for (const item of body.finalAnswers) {
          answers.set(item.attemptQuestionId, storedAnswer(item.answer, item.revision, item.operationId, submittedAt));
          operations.set(item.operationId, {
            operationType: "SaveAnswer",
            revision: item.revision,
            processedAt: submittedAt,
            payload: JSON.stringify(item),
          });
        }
      }

      attemptStatus = "Submitted";
      receipt = {
        receiptId: randomUUID(),
        attemptId,
        status: "Submitted",
        reason: "Student",
        submittedAt,
        finalizedAt: submittedAt,
        deadlineAt: iso(attemptDeadline),
        answerRevisions: QUESTIONS.map((q) => ({
          attemptQuestionId: q.attemptQuestionId,
          revision: answers.get(q.attemptQuestionId)?.revision || 0,
        })),
        answerDigest: "0".repeat(64),
        digestVersion: 1,
      };

      const finalAnswerResults = (body.finalAnswers || []).map((a) => ({
        operationId: a.operationId,
        outcome: "Accepted",
        acceptedRevision: a.revision,
        reason: null,
      }));

      operations.set(body.operationId, {
        operationType: "Submit",
        revision: null,
        processedAt: submittedAt,
        payload: JSON.stringify(body),
      });

      ok(res, {
        receipt,
        finalAnswerResults,
        serverNow: iso(),
      }, "Attempt submitted successfully");
      return;
    }

    // ------------------------------------------------------------------------
    // 10. Coding: run the saved program against the examples, then poll the job
    // ------------------------------------------------------------------------
    const codeRunMatch = pathname.match(new RegExp(`^${BASE}/exam-attempts/([^/]+)/questions/([^/]+)/code-runs$`));
    if (codeRunMatch && method === "POST") {
      const [, reqAttemptId, questionId] = codeRunMatch;
      if (!attemptStarted || reqAttemptId !== attemptId) {
        fail(res, 404, "Attempt not found");
        return;
      }
      if (questionId !== CODING_QUESTION.attemptQuestionId) {
        fail(res, 400, "Select a Coding question.", "INVALID_ANSWER");
        return;
      }
      const body = await parseJson(req);
      if (!Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 1) {
        fail(res, 400, "Validation failed", ["ExpectedRevision: 'Expected Revision' must be between 1 and 9007199254740991."]);
        return;
      }
      const existing = [...codingJobs.entries()].find(([, job]) => job.operationId === body.operationId);
      if (existing) {
        if (existing[1].revision !== body.expectedRevision) {
          fail(res, 409, "Operation ID was already used for a different request.", "CODING_REQUEST_REJECTED");
          return;
        }
        sendJson(res, 202, { success: true, message: "Request processed successfully", data: codingJobView(...existing), errors: null });
        return;
      }
      const saved = answers.get(questionId);
      const refusal = attemptStatus !== "Active" ? "The attempt is no longer accepting code."
        : !saved || saved.kind !== "Coding" || saved.revision !== body.expectedRevision || !saved.sourceCode?.trim()
          ? "Save a valid Coding answer before running or submitting."
        : [...codingJobs.values()].filter((job) => job.questionId === questionId).length >= CODE_RUN_LIMIT
          ? "The Coding limit for this question has been reached." : null;
      if (refusal) {
        fail(res, 409, refusal, "CODING_REQUEST_REJECTED");
        return;
      }
      const submissionId = randomUUID();
      const job = { questionId, operationId: body.operationId, revision: body.expectedRevision, createdAt: Date.now(), result: scriptRun(saved.sourceCode) };
      codingJobs.set(submissionId, job);
      sendJson(res, 202, { success: true, message: "Request processed successfully", data: codingJobView(submissionId, job), errors: null });
      return;
    }

    const codingJobMatch = pathname.match(new RegExp(`^${BASE}/me/coding-jobs/([^/]+)$`));
    if (codingJobMatch && method === "GET") {
      const job = codingJobs.get(codingJobMatch[1]);
      if (!job) {
        fail(res, 404, "Coding submission not found.", "NOT_FOUND");
        return;
      }
      ok(res, codingJobView(codingJobMatch[1], job));
      return;
    }

    // Unmatched
    fail(res, 404, `Endpoint ${method} ${pathname} not found`);
  } catch (err) {
    fail(res, 500, "Internal mock server error", [err.message || String(err)]);
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[MockBackend] Isolated Backend API mock server listening at http://127.0.0.1:${PORT}`);
  console.log(`[MockBackend] Base URL: http://127.0.0.1:${PORT}${BASE}`);
  console.log(`[MockBackend] Health:   http://127.0.0.1:${PORT}/health`);
  console.log(`[MockBackend] Controls: POST /dev/reset | POST /dev/network | POST /dev/empty | POST /dev/extend | POST /dev/consent`);
  const c = consent.view();
  console.log(`[MockBackend] Consent:  activity "${c.scenario.activity}", recording "${c.scenario.recording}"; change them on /dev`);
  console.log(`[MockBackend] Exam day: ${FLOW_MODE} flow; open http://127.0.0.1:${PORT}/dev to check in and open the exam by hand`);
  console.log(`[MockBackend] Coding:   the last question is C; see README for the scripted run results`);
});
