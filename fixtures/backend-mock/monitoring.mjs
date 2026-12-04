// Live monitoring heartbeat for the backend mock (ExamMonitoringController / ExamMonitoringService).
// Mirrors the real checks: a UUID clientSessionId, sequenceNumber > 0, a known cameraStatus, the attempt still active,
// the first clientSessionId kept (MONITORING_SESSION_CHANGED otherwise), and Last seen moved only by a higher number.
// GET /dev/monitoring shows the state with the connection the Examiner would see (Online, Stale at 45 s, Offline at 90 s).
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CAMERA = ["Recording", "PermissionDenied", "DeviceUnavailable", "Stopped", "Unknown"];

export function connection(lastSeenAt, now = Date.now()) {
  if (lastSeenAt === null) return "Unknown";
  const age = now - lastSeenAt;
  return age >= 90_000 ? "Offline" : age >= 45_000 ? "Stale" : "Online";
}

/**
 * @param {object} deps
 * @param {() => { attemptId: string, started: boolean, active: boolean }} deps.attempt
 */
export function createMonitoringMock({ base, ok, fail, parseJson, iso, attempt }) {
  /** attemptId → { clientSessionId, sequenceNumber, lastSeenAt, cameraStatus } */
  let states = new Map();
  function reset() { states = new Map(); }

  async function heartbeat(req, res, attemptId) {
    const body = await parseJson(req);
    if (!uuid.test(body.clientSessionId ?? "") || body.clientSessionId === "00000000-0000-0000-0000-000000000000"
      || !Number.isInteger(body.sequenceNumber) || body.sequenceNumber <= 0 || !CAMERA.includes(body.cameraStatus)) {
      fail(res, 400, "Invalid monitoring heartbeat."); return;
    }
    const a = attempt();
    if (!a.started || attemptId !== a.attemptId) { fail(res, 404, "Monitoring resource not found."); return; }
    if (!a.active) { fail(res, 409, "The attempt is no longer active."); return; }
    let state = states.get(attemptId);
    if (!state) { state = { clientSessionId: body.clientSessionId, sequenceNumber: 0, lastSeenAt: null, cameraStatus: null }; states.set(attemptId, state); }
    if (state.clientSessionId !== body.clientSessionId) {
      fail(res, 409, "Reuse the monitoring session established for this attempt.", "MONITORING_SESSION_CHANGED"); return;
    }
    const now = Date.now();
    if (body.sequenceNumber > state.sequenceNumber) {
      state.sequenceNumber = body.sequenceNumber; state.lastSeenAt = now; state.cameraStatus = body.cameraStatus;
      console.log(`[MockBackend] Heartbeat #${body.sequenceNumber} (${body.cameraStatus})`);
    }
    ok(res, { serverTime: iso(now), lastSeenAt: iso(state.lastSeenAt ?? now), sequenceNumber: state.sequenceNumber });
  }

  /** Returns true when it answered the request. */
  async function handle(req, res, pathname, method) {
    if (pathname === "/dev/monitoring" && method === "GET") {
      const a = attempt();
      const state = states.get(a.attemptId) ?? null;
      ok(res, {
        attemptId: a.attemptId, connection: a.active ? connection(state?.lastSeenAt ?? null) : "NotApplicable",
        lastSeenAt: state?.lastSeenAt ? iso(state.lastSeenAt) : null, sequenceNumber: state?.sequenceNumber ?? 0,
        clientSessionId: state?.clientSessionId ?? null, cameraStatus: state?.cameraStatus ?? null,
      });
      return true;
    }
    const match = pathname.match(new RegExp(`^${base}/exam-attempts/([^/]+)/monitoring/heartbeat$`));
    if (match && method === "POST") { await heartbeat(req, res, match[1]); return true; }
    return false;
  }

  return { handle, reset };
}
