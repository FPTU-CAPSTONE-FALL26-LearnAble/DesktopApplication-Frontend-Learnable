// ==============================================================================
// Consent screens for the backend mock: activity logging (ActivityConsentController) and camera recording
// (RecordingConsentController). Each notice runs one scenario, picked on the /dev page, with POST /dev/consent, or at
// start-up with MOCK_ACTIVITY_SCENARIO / MOCK_RECORDING_SCENARIO. A scenario stays picked across sign-ins; the consent
// records and the "once" failures start again at every sign-in, so each walk through the exam day repeats it.
// ==============================================================================

/** What a scenario does. `kinds` lists the notices it applies to. */
export const CONSENT_SCENARIOS = {
  normal: { kinds: ["activity", "recording"], label: "Asked; I agree works" },
  accepted: { kinds: ["activity", "recording"], label: "Already accepted: no screen" },
  off: { kinds: ["activity", "recording"], label: "Not needed: no screen" },
  "version-change": { kinds: ["activity", "recording"], label: "I agree is refused once: the policy changed to v2" },
  "switched-off": { kinds: ["recording"], label: "I agree is refused: recording was switched off meanwhile" },
  "load-fails-once": { kinds: ["activity", "recording"], label: "Reading the notice fails once (503), then works" },
  "load-drops-once": { kinds: ["activity", "recording"], label: "Reading the notice loses the connection once" },
  "load-forbidden": { kinds: ["activity", "recording"], label: "Reading the notice is refused: not an active student" },
  "load-not-found": { kinds: ["activity", "recording"], label: "Reading the notice is refused: no enrollment" },
  "accept-fails-once": { kinds: ["activity", "recording"], label: "Saving I agree fails once (503), then works" },
  "accept-drops-once": { kinds: ["activity", "recording"], label: "Saving I agree loses the connection once" },
  "accept-forbidden": { kinds: ["activity", "recording"], label: "Saving I agree is refused: not an active student" },
  "accept-not-allowed": { kinds: ["activity", "recording"], label: "Saving I agree is refused: not allowed right now" },
  "accept-locked": { kinds: ["activity", "recording"], label: "Saving I agree is refused: consent is locked" },
  "start-refuses-new-version": { kinds: ["activity", "recording"], label: "Accepted, but the start is refused once: policy changed to v2" },
  "start-refuses": { kinds: ["recording"], label: "Accepted, but the start is always refused (loop guard)" },
};

const CODES = {
  activity: {
    invalid: "INVALID_ACTIVITY_CONSENT", disabled: "ACTIVITY_DISABLED", forbidden: "ACTIVITY_FORBIDDEN",
    notFound: "ACTIVITY_NOT_FOUND", notAllowed: "ACTIVITY_NOT_ALLOWED", locked: "ACTIVITY_CONSENT_LOCKED",
    required: "ACTIVITY_CONSENT_REQUIRED",
  },
  recording: {
    invalid: "INVALID_RECORDING_CONSENT", disabled: "RECORDING_DISABLED", forbidden: "RECORDING_FORBIDDEN",
    notFound: "RECORDING_NOT_FOUND", notAllowed: "RECORDING_NOT_ALLOWED", locked: "CONSENT_LOCKED",
    required: "RECORDING_CONSENT_REQUIRED",
  },
};
const NAME = { activity: "activity", recording: "recording" };
const ACTIVITY_EVENT_TYPES = ["APP_SESSION_STARTED", "APP_SESSION_RECOVERED", "APP_SESSION_ENDED", "QUESTION_OPENED", "ANSWER_CHANGED",
  "SUBMIT_REQUESTED", "EXAM_WINDOW_FOCUS_LOST", "EXAM_WINDOW_FOCUS_GAINED", "EXAM_WINDOW_MINIMIZED", "EXAM_WINDOW_RESTORED",
  "FULLSCREEN_EXITED", "FULLSCREEN_ENTERED", "KEY_SHORTCUT_USED", "COPY_ATTEMPTED", "PASTE_ATTEMPTED", "CUT_ATTEMPTED",
  "FOREGROUND_APP_CHANGED", "MONITORED_APP_STARTED", "MONITORED_APP_STOPPED", "NETWORK_DISCONNECTED", "NETWORK_RECONNECTED",
  "CAMERA_UNAVAILABLE", "CAMERA_RESTORED", "RECORDING_INTERRUPTED", "RECORDING_RESUMED"];
export const CAMERA_POLICIES = ["Block", "AllowWithFlag", "Allow"];

const pick = (kind, value, fallback) => (CONSENT_SCENARIOS[value]?.kinds.includes(kind) ? value : fallback);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * @param {object} deps
 * @param {string} deps.base API base path, e.g. "/api/v1".
 * @param {string} deps.scheduleId The only schedule the student is enrolled in.
 * @param {(res, data, message?) => void} deps.ok
 * @param {(res, status, message, errors?) => void} deps.fail
 * @param {(time?: number) => string} deps.iso
 * @param {(req) => Promise<object>} deps.parseJson
 * @param {() => boolean} deps.attemptStarted
 * @param {() => void} deps.onAllAccepted Called when the last needed notice is accepted.
 */
export function createConsentMock({ base, scheduleId, ok, fail, iso, parseJson, attemptStarted, onAllAccepted }) {
  const legacyOff = { activity: process.env.MOCK_ACTIVITY_ENABLED === "false", recording: process.env.MOCK_RECORDING_REQUIRED === "false" };
  const settings = {
    scenario: {
      activity: pick("activity", process.env.MOCK_ACTIVITY_SCENARIO, legacyOff.activity ? "off" : "normal"),
      recording: pick("recording", process.env.MOCK_RECORDING_SCENARIO, legacyOff.recording ? "off" : "normal"),
    },
    delayMs: Math.max(0, Number(process.env.MOCK_CONSENT_DELAY_MS || 0)),
    cameraPolicy: CAMERA_POLICIES.includes(process.env.MOCK_CAMERA_POLICY) ? process.env.MOCK_CAMERA_POLICY : "AllowWithFlag",
  };
  // Per walk through the exam day: the version on the server, the consent on file, and which one-off failures happened.
  const fresh = () => ({ version: 1, consent: null, used: new Set(), off: false });
  const walk = { activity: fresh(), recording: fresh() };

  const scenario = (kind) => settings.scenario[kind];
  const version = (kind) => `${kind}-policy-v${walk[kind].version}`;
  const needed = (kind) => scenario(kind) !== "off" && !walk[kind].off;
  const accepted = (kind) => walk[kind].consent?.policyVersion === version(kind);
  /** True the first time a one-off failure is asked for in this walk. */
  const once = (kind, what) => !walk[kind].used.has(what) && walk[kind].used.add(what);

  function reset() {
    for (const kind of ["activity", "recording"]) {
      walk[kind] = fresh();
      if (scenario(kind) === "accepted" || scenario(kind).startsWith("start-refuses"))
        walk[kind].consent = { at: iso(), policyVersion: version(kind) };
    }
  }

  function policyView(kind) {
    const on = needed(kind);
    const common = { policyVersion: version(kind), retentionDays: 30, consentAccepted: accepted(kind), uploadGraceSeconds: 600 };
    if (kind === "activity") {
      return { enabled: on, ...common, maxBatchSize: 100, maxMetadataBytes: 2048, flushIntervalSeconds: 5, flushJitterSeconds: 5,
        eventTypes: ACTIVITY_EVENT_TYPES };
    }
    return { enabled: on, recordingRequired: on, cameraUnavailablePolicy: settings.cameraPolicy, ...common,
      segmentDurationSeconds: 60, uploadJitterMaxSeconds: 10, maxSegmentSizeBytes: 52428800 };
  }

  function consentView(kind) {
    const consent = walk[kind].consent;
    return kind === "activity"
      ? { scheduleId, consentAt: consent.at, policyVersion: consent.policyVersion }
      : { scheduleId, recordingConsentAt: consent.at, policyVersion: consent.policyVersion };
  }

  /** Refusals shared by both routes, decided by the scenario. Returns true when it answered. */
  function refuse(res, req, kind, route) {
    const s = scenario(kind);
    const codes = CODES[kind];
    if (s === `${route}-fails-once` && once(kind, `${route}-503`)) {
      fail(res, 503, "The exam service is temporarily unavailable.");
      return true;
    }
    if (s === `${route}-drops-once` && once(kind, `${route}-drop`)) {
      req.socket.destroy(); // The desktop sees a network failure.
      return true;
    }
    if (s === `${route}-forbidden`) {
      fail(res, 403, `Only an active Student can use exam ${NAME[kind]} consent.`, codes.forbidden);
      return true;
    }
    if (s === `${route}-not-found`) {
      fail(res, 404, `Exam ${NAME[kind]} resource not found.`, codes.notFound);
      return true;
    }
    return false;
  }

  async function readPolicy(req, res, kind, id) {
    if (refuse(res, req, kind, "load")) return;
    if (id !== scheduleId) { fail(res, 404, `Exam ${NAME[kind]} resource not found.`, CODES[kind].notFound); return; }
    ok(res, policyView(kind));
  }

  async function accept(req, res, kind, id) {
    const codes = CODES[kind];
    const body = await parseJson(req);
    const extra = Object.keys(body).filter((key) => !["accepted", "policyVersion"].includes(key));
    if (body.accepted !== true || typeof body.policyVersion !== "string" || !body.policyVersion.trim() || body.policyVersion.length > 100 || extra.length) {
      fail(res, 400, `Accept a valid ${NAME[kind]} policy version.`, codes.invalid);
      return;
    }
    if (refuse(res, req, kind, "accept")) return;
    if (id !== scheduleId) { fail(res, 404, `Exam ${NAME[kind]} resource not found.`, codes.notFound); return; }
    const s = scenario(kind);
    if (s === "accept-not-allowed") { fail(res, 409, `The ${NAME[kind]} policy cannot be accepted for this exam.`, codes.notAllowed); return; }
    if (s === "accept-locked") { fail(res, 409, "Consent cannot change after an attempt starts.", codes.locked); return; }
    if (s === "switched-off" && kind === "recording" && !walk[kind].off) {
      walk[kind].off = true;
      fail(res, 503, "Exam recording is disabled.", codes.disabled);
      return;
    }
    if (s === "version-change" && once(kind, "new-version")) walk[kind].version += 1;
    if (!needed(kind) && !attemptStarted()) {
      if (kind === "activity") fail(res, 503, "Activity logging is disabled.", codes.disabled);
      else fail(res, 409, "This exam is not recorded.", codes.notAllowed);
      return;
    }
    if (body.policyVersion !== version(kind)) {
      fail(res, 400, `Accept the version returned by ${kind}-policy.`, codes.invalid);
      return;
    }
    if (!accepted(kind)) {
      if (attemptStarted()) { fail(res, 409, "Consent cannot change after an attempt starts.", codes.locked); return; }
      walk[kind].consent = { at: iso(), policyVersion: body.policyVersion };
      if (allAccepted()) onAllAccepted();
    }
    ok(res, consentView(kind));
  }

  const allAccepted = () => ["activity", "recording"].every((kind) => !needed(kind) || accepted(kind));

  /** The refusal POST .../attempt gives for missing consent, or null. Activity is checked first, as on the server. */
  function startRefusal() {
    for (const kind of ["activity", "recording"]) {
      if (!needed(kind)) continue;
      const s = scenario(kind);
      if (s === "start-refuses") return { code: CODES[kind].required, kind };
      if (s === "start-refuses-new-version" && once(kind, "start-refused")) {
        walk[kind].version += 1; // The student's consent no longer names the current version.
        return { code: CODES[kind].required, kind };
      }
      if (!accepted(kind)) return { code: CODES[kind].required, kind };
    }
    return null;
  }

  /** Handles the consent routes and POST /dev/consent. Returns true when it answered. */
  async function handle(req, res, pathname, method) {
    if (pathname === "/dev/consent" && method === "POST") {
      const body = await parseJson(req);
      for (const kind of ["activity", "recording"]) {
        if (body[kind] === undefined) continue;
        if (!CONSENT_SCENARIOS[body[kind]]?.kinds.includes(kind)) {
          fail(res, 400, `${kind} must be one of: ${Object.keys(CONSENT_SCENARIOS).filter((s) => CONSENT_SCENARIOS[s].kinds.includes(kind)).join(", ")}`);
          return true;
        }
        settings.scenario[kind] = body[kind];
      }
      if (body.delayMs !== undefined) settings.delayMs = Math.max(0, Number(body.delayMs) || 0);
      if (body.cameraPolicy !== undefined) {
        if (!CAMERA_POLICIES.includes(body.cameraPolicy)) { fail(res, 400, `cameraPolicy must be one of: ${CAMERA_POLICIES.join(", ")}`); return true; }
        settings.cameraPolicy = body.cameraPolicy;
      }
      ok(res, view(), "Consent scenarios saved; they apply from the next sign-in (or right away for a screen not reached yet)");
      return true;
    }
    const match = pathname.match(new RegExp(`^${base}/me/exam-schedules/([^/]+)/(activity|recording)-(policy|consent)$`));
    if (!match) return false;
    const [, id, kind, route] = match;
    if (route === "policy" && method !== "GET") return false;
    if (route === "consent" && method !== "POST") return false;
    if (settings.delayMs) await sleep(settings.delayMs);
    if (route === "policy") await readPolicy(req, res, kind, id);
    else await accept(req, res, kind, id);
    return true;
  }

  /** Legacy toggles (POST /dev/activity, /dev/recording): between `off` and `normal`. */
  function toggle(kind, on) {
    const next = typeof on === "boolean" ? on : scenario(kind) === "off";
    settings.scenario[kind] = next ? "normal" : "off";
    return next;
  }

  function view() {
    return {
      ...settings, scenario: { ...settings.scenario },
      activity: { needed: needed("activity"), version: version("activity"), accepted: accepted("activity") },
      recording: { needed: needed("recording"), version: version("recording"), accepted: accepted("recording") },
    };
  }

  reset();
  return { handle, reset, startRefusal, allAccepted, needed, toggle, view };
}
