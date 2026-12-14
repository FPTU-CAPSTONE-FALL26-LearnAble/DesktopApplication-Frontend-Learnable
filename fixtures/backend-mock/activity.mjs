// Activity logging upload for the backend mock (ExamActivitiesController): activity sessions and event batches.
// Mirrors the real service's checks closely enough that a desktop bug shows up here first: schema version 1, 1..100
// events, the per-event metadata allow-list, idempotent resends, conflicts, and the upload window.
// GET /dev/activity-log lists what was stored; POST /dev/activity-upload {"mode": ...} picks a failure scenario.
import { randomUUID } from "node:crypto";

export const ACTIVITY_UPLOAD_MODES = {
  normal: "Uploads are stored",
  "fails-once": "The next upload fails once (503), then works",
  "window-closed": "Every upload is refused: the upload window has closed",
};

const outcome = ["Allowed", "Blocked", "Observed"];
const shortcut = ["CTRL_C", "CTRL_V", "CTRL_X", "CTRL_A", "ALT_TAB", "ALT_F4", "WIN_KEY", "PRINT_SCREEN", "CMD_C", "CMD_V", "CMD_X", "CMD_TAB"];
const network = ["Offline", "Timeout", "ConnectionLost", "Unknown"];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const processName = /^[\p{L}\p{N} ._-]{1,128}$/u;
const app = { processName: { required: true, test: (v) => processName.test(v) }, platform: ["Windows", "macOS", "Linux"] };
/** Event type → allowed metadata: an array of values, or `{ required, test }`. */
const RULES = {
  APP_SESSION_STARTED: {}, SUBMIT_REQUESTED: {}, CAMERA_RESTORED: {}, RECORDING_RESUMED: {},
  EXAM_WINDOW_FOCUS_LOST: {}, EXAM_WINDOW_FOCUS_GAINED: {}, EXAM_WINDOW_MINIMIZED: {}, EXAM_WINDOW_RESTORED: {},
  FULLSCREEN_EXITED: {}, FULLSCREEN_ENTERED: {},
  APP_SESSION_RECOVERED: { reasonCode: ["AppRestart", "CrashRecovery", "Reconnect", "Unknown"] },
  APP_SESSION_ENDED: { reasonCode: ["Submitted", "DeadlineReached", "AppClosed", "Unknown"] },
  QUESTION_OPENED: { attemptQuestionId: { required: true, test: (v) => uuid.test(v) } },
  ANSWER_CHANGED: { attemptQuestionId: { required: true, test: (v) => uuid.test(v) }, answerOperationId: { test: (v) => uuid.test(v) } },
  KEY_SHORTCUT_USED: { shortcut: { required: true, test: (v) => shortcut.includes(v) }, outcome: { required: true, test: (v) => outcome.includes(v) } },
  COPY_ATTEMPTED: { outcome: { required: true, test: (v) => outcome.includes(v) } },
  PASTE_ATTEMPTED: { outcome: { required: true, test: (v) => outcome.includes(v) } },
  CUT_ATTEMPTED: { outcome: { required: true, test: (v) => outcome.includes(v) } },
  FOREGROUND_APP_CHANGED: app,
  MONITORED_APP_STARTED: { ...app, ruleId: { test: (v) => uuid.test(v) } },
  MONITORED_APP_STOPPED: { ...app, ruleId: { test: (v) => uuid.test(v) } },
  NETWORK_DISCONNECTED: { reasonCode: network }, NETWORK_RECONNECTED: { reasonCode: network },
  CAMERA_UNAVAILABLE: { reasonCode: { required: true, test: (v) => ["DeviceMissing", "PermissionDenied", "DeviceBusy", "DeviceDisconnected", "Unknown"].includes(v) } },
  RECORDING_INTERRUPTED: { reasonCode: { required: true, test: (v) => ["EncoderError", "StorageFull", "DeviceLost", "AppSuspended", "Unknown"].includes(v) } },
};

function metadataValid(type, metadata) {
  const rules = RULES[type];
  if (!rules || metadata === null || typeof metadata !== "object" || Array.isArray(metadata)) return false;
  if (Buffer.byteLength(JSON.stringify(metadata)) > 2048) return false;
  for (const [key, value] of Object.entries(metadata)) {
    const rule = rules[key];
    if (!rule || typeof value !== "string") return false;
    if (Array.isArray(rule) ? !rule.includes(value) : !rule.test(value)) return false;
  }
  return Object.entries(rules).every(([key, rule]) => !rule.required || key in metadata);
}

/**
 * @param {object} deps
 * @param {() => { attemptId: string, started: boolean, startedAt: number, captureEndAt: number, questionIds: string[] }} deps.attempt
 * @param {() => boolean} deps.loggingAccepted Activity logging is on and its consent was accepted.
 */
export function createActivityMock({ base, ok, fail, parseJson, iso, attempt, loggingAccepted }) {
  let mode = process.env.MOCK_ACTIVITY_UPLOAD in ACTIVITY_UPLOAD_MODES ? process.env.MOCK_ACTIVITY_UPLOAD : "normal";
  let failedOnce = false;
  /** clientSessionId → session; clientEventId → stored event. */
  let sessions = new Map();
  let events = new Map();
  const GRACE_MS = 600 * 1000;

  function reset() { sessions = new Map(); events = new Map(); failedOnce = false; }
  const canonical = (sessionId, e) => JSON.stringify([sessionId, e.clientEventId, e.sequenceNumber, e.eventType, Date.parse(e.occurredAt), e.clientElapsedMs, e.metadata ?? {}]);

  /** The shared refusals of both write routes. Returns true when it answered. */
  function refuse(res, attemptId) {
    const a = attempt();
    if (!a.started || attemptId !== a.attemptId) { fail(res, 404, "Exam activity resource not found.", "ACTIVITY_NOT_FOUND"); return true; }
    if (!loggingAccepted()) { fail(res, 409, "Activity consent is required.", "ACTIVITY_CONSENT_REQUIRED"); return true; }
    if (mode === "window-closed" || Date.now() >= a.captureEndAt + GRACE_MS) {
      fail(res, 409, "The activity upload window has closed.", "ACTIVITY_UPLOAD_WINDOW_CLOSED"); return true;
    }
    if (mode === "fails-once" && !failedOnce) { failedOnce = true; fail(res, 503, "The exam service is temporarily unavailable."); return true; }
    return false;
  }

  function sessionView(s, a) {
    return { sessionId: s.sessionId, attemptId: a.attemptId, clientSessionId: s.clientSessionId, schemaVersion: 1, serverTime: iso(),
      clientStartedAt: s.clientStartedAt, timelineAnchorAt: s.anchor, timeBasis: s.anchor ? "ServerAnchored" : "Unknown",
      expiresAt: iso(Date.now() + 30 * 86400000), uploadDeadlineAt: iso(a.captureEndAt + GRACE_MS) };
  }

  async function createSession(req, res, attemptId) {
    const body = await parseJson(req);
    if (!uuid.test(body.clientSessionId ?? "") || body.schemaVersion !== 1 || !Number.isFinite(Date.parse(body.clientStartedAt))) {
      fail(res, 400, "A clientSessionId, clientStartedAt and schemaVersion 1 are required.", "INVALID_ACTIVITY_SESSION"); return;
    }
    const a = attempt();
    const existing = sessions.get(body.clientSessionId);
    if (existing && a.started && attemptId === a.attemptId) {
      if (Date.parse(existing.clientStartedAt) !== Date.parse(body.clientStartedAt)) { fail(res, 409, "This clientSessionId was registered with different data.", "ACTIVITY_SESSION_CONFLICT"); return; }
      ok(res, sessionView(existing, a)); return;
    }
    if (refuse(res, attemptId)) return;
    if (sessions.size >= 20) { fail(res, 409, "This attempt has reached its activity-session limit.", "ACTIVITY_SESSION_LIMIT"); return; }
    const anchor = Math.abs(Date.parse(body.clientStartedAt) - Date.now()) <= 5000 ? iso() : null;
    const session = { sessionId: randomUUID(), clientSessionId: body.clientSessionId, clientStartedAt: body.clientStartedAt, anchor };
    sessions.set(body.clientSessionId, session);
    console.log(`[MockBackend] Activity session ${session.sessionId} (${anchor ? "ServerAnchored" : "Unknown"})`);
    ok(res, sessionView(session, a));
  }

  async function appendBatch(req, res, attemptId) {
    const body = await parseJson(req);
    const list = body.events;
    if (!uuid.test(body.sessionId ?? "") || !Array.isArray(list) || list.length < 1 || list.length > 100) {
      fail(res, 400, "Use a sessionId and 1..100 events.", "INVALID_ACTIVITY_BATCH"); return;
    }
    if (refuse(res, attemptId)) return;
    const session = [...sessions.values()].find((s) => s.sessionId === body.sessionId);
    if (!session) { fail(res, 404, "Exam activity resource not found.", "ACTIVITY_NOT_FOUND"); return; }
    if (new Set(list.map((e) => e.clientEventId)).size !== list.length || new Set(list.map((e) => e.sequenceNumber)).size !== list.length) {
      fail(res, 400, "Do not repeat event IDs or sequence numbers within a batch.", "INVALID_ACTIVITY_BATCH"); return;
    }
    const a = attempt();
    const accepted = [], duplicates = [];
    for (const e of list) {
      if (!uuid.test(e.clientEventId ?? "") || !Number.isInteger(e.sequenceNumber) || e.sequenceNumber < 1
        || !Number.isInteger(e.clientElapsedMs) || e.clientElapsedMs < 0 || e.clientElapsedMs > 604800000 || !Number.isFinite(Date.parse(e.occurredAt))) {
        fail(res, 400, "An event needs a UUID, positive sequence, timestamp and bounded elapsed time.", "INVALID_ACTIVITY_EVENT"); return;
      }
      if (!RULES[e.eventType]) { fail(res, 400, "Use an eventType returned by activity-policy.", "INVALID_ACTIVITY_EVENT_TYPE"); return; }
      if (!metadataValid(e.eventType, e.metadata ?? {})) {
        fail(res, 400, "Metadata must match the event's allowed fields and values (maximum 2048 UTF-8 bytes).", "INVALID_ACTIVITY_METADATA"); return;
      }
      const question = e.metadata?.attemptQuestionId;
      if (question && !a.questionIds.includes(question)) { fail(res, 400, "The question does not belong to this attempt's snapshot.", "INVALID_ACTIVITY_QUESTION"); return; }
      const key = canonical(session.sessionId, e);
      const stored = events.get(e.clientEventId)
        ?? [...events.values()].find((s) => s.sessionId === session.sessionId && s.sequenceNumber === e.sequenceNumber);
      if (stored) {
        if (stored.key !== key) { fail(res, 409, "An event ID or sequence number already has different content.", "ACTIVITY_EVENT_CONFLICT"); return; }
        duplicates.push(e.clientEventId);
        continue;
      }
      accepted.push({ ...e, metadata: e.metadata ?? {}, sessionId: session.sessionId, key, receivedAt: iso() });
    }
    for (const e of accepted) events.set(e.clientEventId, e);
    if (accepted.length) console.log(`[MockBackend] Activity +${accepted.length}: ${accepted.map((e) => `${e.sequenceNumber}:${e.eventType}`).join(", ")}`);
    ok(res, { acceptedEventIds: accepted.map((e) => e.clientEventId), duplicateEventIds: duplicates, serverTime: iso() });
  }

  /** Returns true when it answered the request. */
  async function handle(req, res, pathname, method) {
    if (pathname === "/dev/activity-log" && method === "GET") {
      const stored = [...events.values()].sort((x, y) => x.sessionId.localeCompare(y.sessionId) || x.sequenceNumber - y.sequenceNumber)
        .map(({ key, ...e }) => e);
      ok(res, { mode, sessions: [...sessions.values()], events: stored });
      return true;
    }
    if (pathname === "/dev/activity-upload" && method === "POST") {
      const body = await parseJson(req);
      if (!(body.mode in ACTIVITY_UPLOAD_MODES)) { fail(res, 400, `mode must be one of: ${Object.keys(ACTIVITY_UPLOAD_MODES).join(", ")}`); return true; }
      mode = body.mode; failedOnce = false;
      ok(res, { mode }, ACTIVITY_UPLOAD_MODES[mode]);
      return true;
    }
    const sessionMatch = pathname.match(new RegExp(`^${base}/exam-attempts/([^/]+)/activity-sessions$`));
    if (sessionMatch && method === "POST") { await createSession(req, res, sessionMatch[1]); return true; }
    const batchMatch = pathname.match(new RegExp(`^${base}/exam-attempts/([^/]+)/activities/batch$`));
    if (batchMatch && method === "POST") { await appendBatch(req, res, batchMatch[1]); return true; }
    return false;
  }

  return { handle, reset, mode: () => mode };
}
