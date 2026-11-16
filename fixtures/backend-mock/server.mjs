// ==============================================================================
// LearnAble Desktop — Isolated Backend HTTP Mock Server
// Mirrors real ASP.NET API endpoints (http://54.79.78.167:8080/swagger/v1/swagger.json)
// without frontend service-worker coupling, complex moving time windows, or localStorage leaks.
// Run with: node fixtures/backend-mock/server.mjs
// ==============================================================================

import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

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

// Server state (in-memory, reset on server restart or POST /dev/reset)
let emptySchedules = false;
let attemptId = randomUUID(); // New each start, so answers kept on this computer from an earlier run never meet a reset server under the same attempt.
let attemptStatus = "Active"; // "Active" | "Submitted"
let attemptDeadline = Date.now() + 60 * 60 * 1000; // 60 minutes
let attemptStartedAt = Date.now() - 60 * 1000;
let answers = new Map(); // questionId -> { kind, selectedOptionIds, text, revision, lastOperationId, serverSavedAt }
let operations = new Map(); // operationId -> { operationType, revision, processedAt, payload }
let receipt = null;
// Activity logging consent (ActivityConsentController). On by default so the consent step can be exercised;
// start the server with MOCK_ACTIVITY_ENABLED=false, or POST /dev/activity, to turn it off.
const ACTIVITY_POLICY_VERSION = "activity-policy-v1";
let activityEnabled = process.env.MOCK_ACTIVITY_ENABLED !== "false";
let activityConsent = null; // { consentAt, policyVersion }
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
// Like the real service, no attempt exists until POST .../attempt creates it.
let attemptStarted = false;

function resetState() {
  activityConsent = null;
  attemptStarted = false;
  emptySchedules = false;
  attemptId = randomUUID();
  attemptStatus = "Active";
  attemptDeadline = Date.now() + 60 * 60 * 1000;
  attemptStartedAt = Date.now() - 60 * 1000;
  answers.clear();
  operations.clear();
  receipt = null;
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
    questions: QUESTIONS,
    answers: savedAnswers,
    receipt,
  };
}

const server = createServer(async (req, res) => {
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

    if (pathname === "/dev/activity" && method === "POST") {
      const body = await parseJson(req);
      activityEnabled = typeof body.enabled === "boolean" ? body.enabled : !activityEnabled;
      ok(res, { activityEnabled, consent: activityConsent }, `Activity logging ${activityEnabled ? "enabled" : "disabled"}`);
      return;
    }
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

      const now = Date.now();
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
              startsAt: iso(now - 10 * 60 * 1000), // started 10m ago
              endsAt: iso(now + 80 * 60 * 1000),   // ends in 80m
              entryOpensAt: iso(now - 30 * 60 * 1000),
              entryClosesAt: iso(now + 20 * 60 * 1000),
              openedAt: iso(now - 10 * 60 * 1000),
              openedBy: id(504),
              closedAt: null,
              invigilationSlotId: null,
              status: "Open",
            },
            seatCode: "A-01",
            invigilatorRole: null,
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
      ok(res, {
        examScheduleId: SCHEDULE_ID,
        enrollmentId: ENROLLMENT_ID,
        state: attemptStatus === "Submitted" ? "Submitted" : "ReadyToStart",
        canEnterWaitingRoom: true,
        canStartExam: attemptStatus !== "Submitted",
        scheduleStatus: "Open",
        attendanceStatus: "Present",
        openedAt: iso(Date.now() - 10 * 60 * 1000),
        attemptId: attemptStarted && attemptStatus === "Active" ? attemptId : null,
        serverTime: iso(),
        messageCode: attemptStatus === "Submitted" ? "EXAM_SUBMITTED" : "EXAM_READY_TO_START",
        announcementText: attemptStatus === "Submitted" ? "Your attempt has been submitted." : "The exam is open.",
      });
      return;
    }

    // ------------------------------------------------------------------------
    // 4b. Activity Logging Consent (ActivityConsentController)
    // ------------------------------------------------------------------------
    const activityPolicyMatch = pathname.match(new RegExp(`^${BASE}/me/exam-schedules/([^/]+)/activity-policy$`));
    if (activityPolicyMatch && method === "GET") {
      if (activityPolicyMatch[1] !== SCHEDULE_ID) {
        fail(res, 404, "Exam activity resource not found.", "ACTIVITY_NOT_FOUND");
        return;
      }
      ok(res, {
        enabled: activityEnabled,
        policyVersion: ACTIVITY_POLICY_VERSION,
        retentionDays: 30,
        consentAccepted: activityConsent?.policyVersion === ACTIVITY_POLICY_VERSION,
        uploadGraceSeconds: 600,
        maxBatchSize: 100,
        maxMetadataBytes: 2048,
        flushIntervalSeconds: 5,
        flushJitterSeconds: 5,
        eventTypes: ["APP_SESSION_STARTED", "APP_SESSION_RECOVERED", "APP_SESSION_ENDED", "QUESTION_OPENED", "ANSWER_CHANGED",
          "SUBMIT_REQUESTED", "EXAM_WINDOW_FOCUS_LOST", "EXAM_WINDOW_FOCUS_GAINED", "EXAM_WINDOW_MINIMIZED", "EXAM_WINDOW_RESTORED",
          "FULLSCREEN_EXITED", "FULLSCREEN_ENTERED", "KEY_SHORTCUT_USED", "COPY_ATTEMPTED", "PASTE_ATTEMPTED", "CUT_ATTEMPTED",
          "FOREGROUND_APP_CHANGED", "MONITORED_APP_STARTED", "MONITORED_APP_STOPPED", "NETWORK_DISCONNECTED", "NETWORK_RECONNECTED",
          "CAMERA_UNAVAILABLE", "CAMERA_RESTORED", "RECORDING_INTERRUPTED", "RECORDING_RESUMED"],
      });
      return;
    }
    const activityConsentMatch = pathname.match(new RegExp(`^${BASE}/me/exam-schedules/([^/]+)/activity-consent$`));
    if (activityConsentMatch && method === "POST") {
      const body = await parseJson(req);
      const extra = Object.keys(body).filter((key) => !["accepted", "policyVersion"].includes(key));
      if (body.accepted !== true || typeof body.policyVersion !== "string" || !body.policyVersion.trim() || body.policyVersion.length > 100 || extra.length) {
        fail(res, 400, "Accept a valid activity policy version.", "INVALID_ACTIVITY_CONSENT");
        return;
      }
      if (activityConsentMatch[1] !== SCHEDULE_ID) {
        fail(res, 404, "Exam activity resource not found.", "ACTIVITY_NOT_FOUND");
        return;
      }
      if (!attemptStarted && !activityEnabled) {
        fail(res, 503, "Activity logging is disabled.", "ACTIVITY_DISABLED");
        return;
      }
      if (body.policyVersion !== ACTIVITY_POLICY_VERSION) {
        fail(res, 400, "Accept the version returned by activity-policy.", "INVALID_ACTIVITY_CONSENT");
        return;
      }
      if (activityConsent?.policyVersion !== body.policyVersion) {
        if (attemptStarted) {
          fail(res, 409, "Consent cannot change after an attempt starts.", "ACTIVITY_CONSENT_LOCKED");
          return;
        }
        activityConsent = { consentAt: iso(), policyVersion: body.policyVersion };
      }
      ok(res, { scheduleId: SCHEDULE_ID, ...activityConsent });
      return;
    }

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
      if (!attemptStarted && activityEnabled && activityConsent?.policyVersion !== ACTIVITY_POLICY_VERSION) {
        fail(res, 409, "Accept the activity policy before starting the exam.", "ACTIVITY_CONSENT_REQUIRED");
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

      // Store answer
      answers.set(questionId, {
        kind: body.answer.kind,
        selectedOptionIds: body.answer.selectedOptionIds ? [...body.answer.selectedOptionIds].sort() : [],
        text: body.answer.text || null,
        revision: body.revision,
        lastOperationId: body.operationId,
        serverSavedAt: savedAt,
      });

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
          answers.set(item.attemptQuestionId, {
            kind: item.answer.kind,
            selectedOptionIds: item.answer.selectedOptionIds ? [...item.answer.selectedOptionIds].sort() : [],
            text: item.answer.text || null,
            revision: item.revision,
            lastOperationId: item.operationId,
            serverSavedAt: submittedAt,
          });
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
  console.log(`[MockBackend] Controls: POST /dev/reset | POST /dev/empty | POST /dev/extend`);
});
