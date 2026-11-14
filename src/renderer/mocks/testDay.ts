import { HttpResponse, http } from "msw";
import type { AnswerOperation, AttemptSnapshot, SubmissionResult } from "@shared/domain/attempt";
import { answerSelectionSchema, submissionRequestSchema } from "@shared/contracts/attempt";
import { z } from "zod";
import type { EntryStatus } from "@shared/domain/entry-status";
import { demoMultipleResponseQuestion, demoQuestions } from "./examQuestions";

/** Development-only ordinary HTTP simulation. No device, signing, socket or proctoring authority. */
/** `mixed` is the open exam with a paper that also holds a multiple-response question. */
export const MOCK_SCENARIOS = ["one", "several", "none", "late", "checkedIn", "absent", "inProgress", "startFails", "open", "mixed"] as const;
export type MockScenario = (typeof MOCK_SCENARIOS)[number];
const BASE = "/api/v1";
const MINUTE = 60_000;
const storageKey = "learnable.mock.http.v2";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const iso = (time = Date.now()) => new Date(time).toISOString();
interface MockSchedule {
  scheduleId: string; enrollmentId: string; startsAt: number; endsAt: number; checkInAt: number | null;
  absent?: boolean; openedAt: string | null; attempt: AttemptSnapshot | null;
}
interface Operation { payload: string; response: unknown; operationType: "SaveAnswer" | "Submit"; acceptedRevision: number | null; processedAt: string }
interface MockState { scenario: MockScenario; schedules: MockSchedule[]; operations: Record<string, Operation> }
let state: MockState | undefined;
export function readMockScenario(): MockScenario {
  const value = new URLSearchParams(location.search).get("scenario") ?? localStorage.getItem("learnable.mock.scenario");
  // Interactive development defaults to an always-open exam; tests keep the deterministic "one" scenario.
  return MOCK_SCENARIOS.includes(value as MockScenario) ? value as MockScenario : import.meta.env.MODE === "test" ? "one" : "open";
}
function persist() { localStorage.setItem(storageKey, JSON.stringify(state)); }
export function resetTestDayMock(scenario: MockScenario = readMockScenario(), now = Date.now()) {
  const make = (n: number, start = now + 40_000, check: number | null = now + 8_000): MockSchedule => ({
    scheduleId: id(n), enrollmentId: id(100 + n), startsAt: start, endsAt: start + 90 * MINUTE,
    checkInAt: check, openedAt: null, attempt: null,
  });
  const schedules = scenario === "several" ? [make(1), make(2), make(3, now + 5 * 60 * MINUTE, null)]
    : scenario === "none" ? [make(9, now - 20 * MINUTE, null)]
    : scenario === "open" || scenario === "mixed" ? [make(1, now - MINUTE, now - 2 * MINUTE)]
    : scenario === "absent" ? [{ ...make(1, now + 40_000, null), absent: true }]
    : [make(1, scenario === "late" ? now - 75 * MINUTE : scenario === "inProgress" ? now - 20 * MINUTE : now + 40_000,
      scenario === "checkedIn" || scenario === "inProgress" ? now - MINUTE : scenario === "late" ? now + 3_000 : now + 8_000)];
  state = { scenario, schedules, operations: {} };
  if (scenario === "open" || scenario === "mixed") schedules[0].openedAt = iso(now);
  if (scenario === "late" || scenario === "inProgress") schedules[0].openedAt = iso(now - 20 * MINUTE);
  if (scenario === "inProgress") schedules[0].attempt = createAttempt(schedules[0], now - 20 * MINUTE);
  persist();
  return state;
}
function current(): MockState {
  if (!state) {
    const saved = localStorage.getItem(storageKey);
    if (saved) state = JSON.parse(saved) as MockState;
  }
  // The open-exam scenario exists so a presenter always finds an enterable exam: renew it once its entry window has closed.
  if ((state?.scenario === "open" || state?.scenario === "mixed") && !state.schedules[0]?.attempt
    && Date.now() >= state.schedules[0].startsAt + 8 * MINUTE) return resetTestDayMock(state.scenario);
  if (state && readMockScenario() !== state.scenario && new URLSearchParams(location.search).has("scenario")) return resetTestDayMock();
  return state ?? resetTestDayMock();
}
function createAttempt(schedule: MockSchedule, now = Date.now()): AttemptSnapshot {
  return {
    attemptId: crypto.randomUUID(), enrollmentId: schedule.enrollmentId, examScheduleId: schedule.scheduleId,
    examPaperId: id(500), paperVersion: 1, status: "Active", startedAt: iso(now),
    deadlineAt: iso(Math.min(now + 60 * MINUTE, schedule.endsAt)), serverNow: iso(), remainingSeconds: 3600,
    durationMinutes: 60, extraTimeMinutes: 0, snapshotVersion: 1, answers: [], receipt: null,
    questions: (current().scenario === "mixed" ? [...demoQuestions, demoMultipleResponseQuestion] : demoQuestions).map((q, index) => ({
      attemptQuestionId: id(1000 + index), questionType: q.kind === "multiple" ? "Multiple" : "Single", position: index + 1,
      content: q.stem, maxWords: null, audio: null,
      options: q.options.map((o, option) => ({ optionId: id(2000 + index * 10 + option), position: option + 1, label: o.letter, content: o.text, audio: null })),
    })),
  };
}
function finalize(attempt: AttemptSnapshot, reason: "Student" | "Deadline") {
  if (attempt.status !== "Active") return;
  attempt.status = "Submitted";
  attempt.remainingSeconds = 0;
  attempt.receipt = { receiptId: crypto.randomUUID(), attemptId: attempt.attemptId, status: "Submitted", reason,
    submittedAt: reason === "Deadline" ? attempt.deadlineAt : iso(), finalizedAt: iso(), deadlineAt: attempt.deadlineAt,
    answerRevisions: attempt.questions.map(q => ({ attemptQuestionId: q.attemptQuestionId, revision: attempt.answers.find(a => a.attemptQuestionId === q.attemptQuestionId)?.revision ?? 0 })),
    // Synthetic digest for this UI fixture; never signature/unlock evidence.
    answerDigest: "0".repeat(64), digestVersion: 1 };
  persist();
}
function refresh(attempt: AttemptSnapshot) {
  attempt.serverNow = iso();
  attempt.remainingSeconds = attempt.status === "Active" ? Math.max(0, Math.floor((Date.parse(attempt.deadlineAt) - Date.now()) / 1000)) : 0;
  if (Date.now() >= Date.parse(attempt.deadlineAt)) finalize(attempt, "Deadline");
  return attempt;
}
function entry(schedule: MockSchedule): EntryStatus {
  if (schedule.attempt) refresh(schedule.attempt);
  const absent = Boolean(schedule.absent);
  const present = !absent && schedule.checkInAt !== null && Date.now() >= schedule.checkInAt;
  const entryClosed = Date.now() >= schedule.startsAt + 10 * MINUTE || Date.now() >= schedule.endsAt;
  // Like the exam service, an absence is reported before the closed entry window.
  const value = schedule.attempt ? schedule.attempt.status === "Submitted" ? "Submitted" : "InProgress"
    : absent ? "Absent"
    : entryClosed || (schedule.openedAt && Date.now() < schedule.startsAt) ? "Unavailable" : !present ? "NotCheckedIn"
      : schedule.openedAt ? "ReadyToStart" : "WaitingForOpen";
  const messages = {
    NotCheckedIn: ["EXAM_CHECK_IN_REQUIRED", "Please wait for check-in."],
    Absent: ["STUDENT_ABSENT", "Bạn đã được ghi nhận vắng trong ca thi này."],
    WaitingForOpen: ["EXAM_WAITING_FOR_OPEN", "Please wait for the lecturer to open the exam."],
    ReadyToStart: ["EXAM_READY_TO_START", "The exam is open."], InProgress: ["EXAM_IN_PROGRESS", "Recovering your attempt."],
    Submitted: ["EXAM_SUBMITTED", "Your attempt has been submitted."], Unavailable: ["EXAM_ENTRY_CLOSED", "The entry window is closed."],
  };
  return { examScheduleId: schedule.scheduleId, enrollmentId: schedule.enrollmentId, state: value,
    canEnterWaitingRoom: value === "WaitingForOpen" || value === "ReadyToStart", canStartExam: value === "ReadyToStart",
    scheduleStatus: schedule.openedAt ? "Open" : "Published", attendanceStatus: absent ? "Absent" : present ? "Present" : "NotCheckedIn",
    openedAt: schedule.openedAt, attemptId: schedule.attempt?.attemptId ?? null, serverTime: iso(),
    messageCode: messages[value][0], announcementText: messages[value][1] };
}
export function reverseMockAbsence(scheduleId: string): boolean {
  const schedule = current().schedules.find(s => s.scheduleId === scheduleId);
  if (!schedule || !schedule.absent) return false;
  schedule.absent = false;
  schedule.checkInAt = Date.now();
  persist();
  return true;
}
export function openMockExam(scheduleId: string): boolean {
  const schedule = current().schedules.find(s => s.scheduleId === scheduleId);
  if (!schedule || schedule.openedAt || Date.now() < schedule.startsAt - 30 * MINUTE || Date.now() >= schedule.endsAt) return false;
  schedule.openedAt = iso(); persist(); return true;
}
export function openAvailableMockExams() { current().schedules.forEach(s => openMockExam(s.scheduleId)); }
export function reverseAllMockAbsences() { current().schedules.forEach(s => reverseMockAbsence(s.scheduleId)); }
const ok = (data: unknown, status = 200, headers?: HeadersInit) => HttpResponse.json({ success: true, message: "Request processed successfully", data, errors: null }, { status, headers });
const fail = (code: string, status = 409) => HttpResponse.json({ success: false, message: code, data: null, errors: [code] }, { status });
function authenticated(request: Request) { return request.headers.get("Authorization") === "Bearer mock-jwt-token"; }
function findAttempt(attemptId: unknown) { return current().schedules.find(s => s.attempt?.attemptId === attemptId)?.attempt; }
const answerSchema = z.object({ operationId: z.string().uuid(), baseRevision: z.number().int().safe().nonnegative(), revision: z.number().int().safe().positive(),
  answer: answerSelectionSchema,
}).strict().refine(op => op.revision === op.baseRevision + 1);
const operationKey = (attempt: AttemptSnapshot, operationId: string) => `${attempt.attemptId}:${operationId}`;
const answerPayload = (questionId: string, operation: AnswerOperation) => JSON.stringify({ questionId, operation });
function validateAnswer(attempt: AttemptSnapshot, questionId: string, operation: AnswerOperation): string | null {
  const previous = current().operations[operationKey(attempt, operation.operationId)];
  if (previous) return previous.payload === answerPayload(questionId, operation) ? null : "OPERATION_ID_REUSED";
  const question = attempt.questions.find(q => q.attemptQuestionId === questionId);
  if (!question) return "RESOURCE_NOT_FOUND";
  if (operation.answer.kind !== question.questionType
    || operation.answer.selectedOptionIds.some(option => !question.options.some(o => o.optionId === option))) return "INVALID_ANSWER";
  const accepted = attempt.answers.find(a => a.attemptQuestionId === questionId);
  return (accepted?.revision ?? 0) === operation.baseRevision ? null : "ANSWER_REVISION_CONFLICT";
}
const answerFailure = (code: string) => fail(code, code === "RESOURCE_NOT_FOUND" ? 404 : code === "INVALID_ANSWER" ? 400 : 409);
function applyAnswer(attempt: AttemptSnapshot, questionId: string, operation: AnswerOperation) {
  const key = operationKey(attempt, operation.operationId);
  const payload = answerPayload(questionId, operation);
  const previous = current().operations[key];
  const error = validateAnswer(attempt, questionId, operation);
  if (error) return { error };
  if (previous) return { revision: previous.acceptedRevision!, replay: true, savedAt: previous.processedAt };
  const savedAt = iso();
  // Like the exam service, a selection is held in canonical (ordinal) order.
  const answer = { attemptQuestionId: questionId, answer: { ...operation.answer, selectedOptionIds: [...operation.answer.selectedOptionIds].sort(), text: null }, revision: operation.revision, lastOperationId: operation.operationId, serverSavedAt: savedAt };
  attempt.answers = [...attempt.answers.filter(a => a.attemptQuestionId !== questionId), answer];
  current().operations[key] = { payload, response: null, operationType: "SaveAnswer", acceptedRevision: operation.revision, processedAt: savedAt };
  persist();
  return { revision: operation.revision, replay: false, savedAt };
}

export const testDayHandlers = [
  http.get(`${BASE}/me/exam-schedules`, ({ request }) => {
    if (!authenticated(request)) return new HttpResponse(null, { status: 401 });
    const query = new URL(request.url).searchParams;
    const pageNumber = Number(query.get("page") ?? 1), pageSize = Number(query.get("pageSize") ?? 20);
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) return fail("VALIDATION_ERROR", 400);
    const all = current().schedules.filter(s => s.endsAt > Date.parse(query.get("from") ?? "") && s.startsAt < Date.parse(query.get("to") ?? ""));
    const totalPages = Math.ceil(all.length / pageSize);
    return ok({ items: all.slice((pageNumber - 1) * pageSize, pageNumber * pageSize).map(s => ({
      schedule: { examScheduleId: s.scheduleId, examSubjectId: id(501), examShiftId: id(502), examRoomId: id(503),
        examName: "Final exam", roomName: "BE-301", startsAt: iso(s.startsAt), endsAt: iso(s.endsAt),
        entryOpensAt: iso(s.startsAt - 30 * MINUTE), entryClosesAt: iso(s.startsAt + 10 * MINUTE),
        openedAt: s.openedAt, openedBy: s.openedAt ? id(504) : null, closedAt: null, invigilationSlotId: null,
        status: s.openedAt ? "Open" : "Published" }, seatCode: null, invigilatorRole: null })),
      pageNumber, pageSize, totalCount: all.length, totalPages, hasPreviousPage: pageNumber > 1, hasNextPage: pageNumber < totalPages });
  }),
  http.get(`${BASE}/me/exam-schedules/:id/entry-status`, ({ request, params }) => {
    if (!authenticated(request)) return new HttpResponse(null, { status: 401 });
    const schedule = current().schedules.find(s => s.scheduleId === params.id);
    return schedule ? ok(entry(schedule)) : fail("NOT_FOUND", 404);
  }),
  http.all(`${BASE}/me/exam-schedules/:id/attempt`, ({ request, params }) => {
    if (!authenticated(request)) return new HttpResponse(null, { status: 401 });
    if (request.method !== "GET" && request.method !== "POST") return new HttpResponse(null, { status: 405 });
    const schedule = current().schedules.find(s => s.scheduleId === params.id);
    if (!schedule) return fail("NOT_FOUND", 404);
    if (schedule.attempt) return ok(refresh(schedule.attempt));
    if (request.method === "GET") return fail("ATTEMPT_NOT_STARTED", 404);
    if (current().scenario === "startFails") return fail("SERVER_ERROR", 500);
    if (!schedule.openedAt) return fail("EXAM_NOT_OPEN");
    if (Date.now() < schedule.startsAt || Date.now() >= schedule.startsAt + 10 * MINUTE || Date.now() >= schedule.endsAt) return fail("ENTRY_WINDOW_CLOSED");
    if (!entry(schedule).canStartExam) return fail("CHECK_IN_REQUIRED");
    schedule.attempt = createAttempt(schedule); persist();
    return ok(refresh(schedule.attempt), 201, { Location: `${BASE}/exam-attempts/${schedule.attempt.attemptId}` });
  }),
  http.get(`${BASE}/exam-attempts/:id`, ({ request, params }) => {
    if (!authenticated(request)) return new HttpResponse(null, { status: 401 });
    const attempt = findAttempt(params.id);
    return attempt ? ok(refresh(attempt)) : fail("NOT_FOUND", 404);
  }),
  http.put(`${BASE}/exam-attempts/:id/answers/:questionId`, async ({ request, params }) => {
    if (!authenticated(request)) return new HttpResponse(null, { status: 401 });
    const attempt = findAttempt(params.id);
    if (!attempt) return fail("RESOURCE_NOT_FOUND", 404);
    const parsed = answerSchema.safeParse(await request.json());
    if (!parsed.success) return fail("VALIDATION_FAILED", 400);
    const wasActive = attempt.status === "Active";
    refresh(attempt);
    const previous = current().operations[operationKey(attempt, parsed.data.operationId)];
    if (!previous && attempt.status !== "Active") return fail(wasActive ? "DEADLINE_REACHED" : "ATTEMPT_FINALIZED");
    const result = applyAnswer(attempt, String(params.questionId), parsed.data);
    if (result.error) return answerFailure(result.error);
    return ok({ attemptId: attempt.attemptId, attemptQuestionId: params.questionId, operationId: parsed.data.operationId,
      acceptedRevision: result.revision, serverSavedAt: result.savedAt, serverNow: iso(), deadlineAt: attempt.deadlineAt, status: attempt.status });
  }),
  http.post(`${BASE}/exam-attempts/:id/operations/status`, async ({ request, params }) => {
    if (!authenticated(request)) return new HttpResponse(null, { status: 401 });
    const attempt = findAttempt(params.id);
    if (!attempt) return fail("RESOURCE_NOT_FOUND", 404);
    const parsed = z.object({ operationIds: z.array(z.string().uuid()).min(1).max(100) }).strict().safeParse(await request.json());
    if (!parsed.success) return fail("VALIDATION_FAILED", 400);
    return ok({ attemptId: attempt.attemptId, serverNow: iso(), operations: parsed.data.operationIds.map(operationId => {
      const operation = current().operations[operationKey(attempt, operationId)];
      return { operationId, found: Boolean(operation), operationType: operation?.operationType ?? null,
        acceptedRevision: operation?.acceptedRevision ?? null, processedAt: operation?.processedAt ?? null };
    }) });
  }),
  http.post(`${BASE}/exam-attempts/:id/submit`, async ({ request, params }) => {
    if (!authenticated(request)) return new HttpResponse(null, { status: 401 });
    const attempt = findAttempt(params.id);
    if (!attempt) return fail("RESOURCE_NOT_FOUND", 404);
    const parsed = submissionRequestSchema.safeParse(await request.json());
    if (!parsed.success) return fail("VALIDATION_FAILED", 400);
    const body = parsed.data, payload = JSON.stringify(body), key = operationKey(attempt, body.operationId);
    const previous = current().operations[key];
    if (previous) return previous.payload === payload ? ok(previous.response) : fail("OPERATION_ID_REUSED");
    const wasActive = attempt.status === "Active";
    refresh(attempt);
    // Like the provider, validate the complete active batch before applying any prefix.
    // Reused operation IDs must also match when the attempt has already finalized.
    for (const { attemptQuestionId, ...operation } of body.finalAnswers) {
      if (attempt.status === "Active" || current().operations[operationKey(attempt, operation.operationId)]) {
        const error = validateAnswer(attempt, attemptQuestionId, operation);
        if (error) return answerFailure(error);
      }
    }
    const finalAnswerResults: SubmissionResult["finalAnswerResults"] = body.finalAnswers.map(({ attemptQuestionId, ...operation }) => {
      const known = current().operations[operationKey(attempt, operation.operationId)];
      const reason = !known && attempt.status !== "Active" ? wasActive ? "DEADLINE_REACHED" : "ATTEMPT_FINALIZED" : null;
      const result = reason ? { error: reason } : applyAnswer(attempt, attemptQuestionId, operation);
      return result.error ? { operationId: operation.operationId, outcome: "NotApplied", acceptedRevision: null, reason: result.error }
        : { operationId: operation.operationId, outcome: result.replay ? "AlreadyAccepted" : "Accepted", acceptedRevision: result.revision!, reason: null };
    });
    finalize(attempt, "Student");
    const result = { receipt: attempt.receipt, finalAnswerResults, serverNow: iso() };
    current().operations[key] = { payload, response: result, operationType: "Submit", acceptedRevision: null, processedAt: iso() };
    persist();
    return ok(result);
  }),
];
