// Proctoring camera recording for the backend mock (AttemptProctoringRecordingsController, ProctoringRecordingsController).
// Mirrors the real checks the desktop depends on: one session per clientRecordingId (idempotent), consent and an active
// attempt to open one, segment metadata (MP4, size, SHA-256, offset, duration), no reused numbers or overlapping times,
// the capture window, local upload with the sign-in, checksum on upload, and verification on complete. Verification here
// only checks the MP4 `ftyp` header and keeps the file; the real service runs ffprobe (one H.264 stream, no audio).
// Uploaded segments are written to <tmp>/learnable-mock-recordings/<recordingId>/<n>.mp4 so they can be played back.
// GET /dev/recordings shows every session and its segments.
import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SETTINGS = { segmentDurationSeconds: 60, uploadJitterMaxSeconds: 5, maxSegmentSizeBytes: 10 * 1024 * 1024, maxSegmentsPerRecording: 2000,
  maxSegmentDurationSeconds: 70, maxRecordingsPerAttempt: 10, uploadGraceSeconds: 600, uploadUrlLifetimeSeconds: 300 };
export const RECORDINGS_DIR = join(tmpdir(), "learnable-mock-recordings");

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => { size += chunk.length; if (size > limit) { reject(new Error("too large")); req.destroy(); } else chunks.push(chunk); });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

/**
 * @param {object} deps
 * @param {() => { attemptId: string, started: boolean, active: boolean, deadlineAt: number, submittedAt: number | null }} deps.attempt
 * @param {() => { needed: boolean, accepted: boolean, version: string }} deps.recordingConsent
 */
export function createRecordingMock({ base, sendJson, ok, fail, parseJson, iso, attempt, recordingConsent }) {
  /** recordingId → recording */
  let recordings = new Map();
  function reset() { recordings = new Map(); }

  const captureEnd = (a) => Math.min(a.submittedAt ?? Infinity, a.deadlineAt);
  const uploadDeadline = (a) => captureEnd(a) + SETTINGS.uploadGraceSeconds * 1000;
  function status(r) {
    const ready = new Set([...r.segments.values()].filter((s) => s.status === "Ready").map((s) => s.sequenceNumber));
    const missing = r.lastSequenceNumber === null ? [] : Array.from({ length: r.lastSequenceNumber }, (_, i) => i + 1).filter((n) => !ready.has(n));
    if (r.completedAt === null) return { status: "Recording", missing };
    return { status: missing.length === 0 ? "Ready" : Date.now() >= uploadDeadline(attempt()) ? "Incomplete" : "Finalizing", missing };
  }
  function view(r) {
    const { status: state, missing } = status(r);
    const items = [...r.segments.values()].sort((x, y) => x.sequenceNumber - y.sequenceNumber).map((s) => ({
      sequenceNumber: s.sequenceNumber, status: s.status, contentType: s.contentType, expectedSizeBytes: s.sizeBytes,
      verifiedSizeBytes: s.status === "Ready" ? s.sizeBytes : null, startedOffsetMs: s.startedOffsetMs, durationMs: s.durationMs,
      verifiedDurationMs: s.status === "Ready" ? s.durationMs : null, verifiedAt: s.verifiedAt, failureCode: s.failureCode, canDeleteLocalFile: s.status === "Ready",
    }));
    return {
      recordingId: r.recordingId, attemptId: r.attemptId, status: state, revision: randomUUID(), startedAt: iso(r.startedAt),
      completedAt: r.completedAt ? iso(r.completedAt) : null, expiresAt: iso(r.startedAt + 30 * 86_400_000),
      uploadDeadlineAt: iso(uploadDeadline(attempt())), lastSequenceNumber: r.lastSequenceNumber,
      segmentDurationSeconds: SETTINGS.segmentDurationSeconds, uploadJitterMaxSeconds: SETTINGS.uploadJitterMaxSeconds,
      maxSegmentSizeBytes: SETTINGS.maxSegmentSizeBytes, maxSegmentsPerRecording: SETTINGS.maxSegmentsPerRecording,
      policyVersion: recordingConsent().version,
      segments: { items, pageNumber: 1, pageSize: 20, totalCount: items.length, totalPages: items.length ? 1 : 0 },
      missingSequenceNumbers: missing,
    };
  }

  async function start(req, res, attemptId) {
    const body = await parseJson(req);
    const extra = Object.keys(body).filter((k) => k !== "clientRecordingId");
    if (extra.length) { fail(res, 400, `Unknown fields: ${extra.join(", ")}`); return; }
    if (!uuid.test(body.clientRecordingId ?? "") || /^0{8}-/.test(body.clientRecordingId)) {
      fail(res, 400, "clientRecordingId is required.", "INVALID_CLIENT_RECORDING_ID"); return;
    }
    const a = attempt();
    if (!a.started || attemptId !== a.attemptId) { fail(res, 404, "Recording resource not found.", "RECORDING_NOT_FOUND"); return; }
    const consent = recordingConsent();
    if (!consent.needed) { fail(res, 409, "Recording is not enabled for this attempt.", "RECORDING_NOT_ALLOWED"); return; }
    const mine = [...recordings.values()].filter((r) => r.attemptId === attemptId);
    const previous = mine.find((r) => r.clientRecordingId === body.clientRecordingId);
    if (previous) { ok(res, view(previous)); return; }
    if (!a.active) { fail(res, 409, "New recording sessions can only start during an active attempt.", "ATTEMPT_FINALIZED"); return; }
    if (!consent.accepted) { fail(res, 409, "Recording consent is required.", "RECORDING_CONSENT_REQUIRED"); return; }
    if (mine.length >= SETTINGS.maxRecordingsPerAttempt) { fail(res, 409, "This attempt has reached its recording-session limit.", "RECORDING_LIMIT_REACHED"); return; }
    const r = { recordingId: randomUUID(), attemptId, clientRecordingId: body.clientRecordingId, startedAt: Date.now(), completedAt: null,
      lastSequenceNumber: null, segments: new Map() };
    recordings.set(r.recordingId, r);
    console.log(`[MockBackend] Recording session ${r.recordingId} started`);
    sendJson(res, 201, { success: true, message: "Created", data: view(r), errors: null });
  }

  /** The recording, refused like the real service when it cannot take uploads. Returns null when it answered. */
  function writable(res, recordingId) {
    const r = recordings.get(recordingId);
    const a = attempt();
    if (!r || r.attemptId !== a.attemptId) { fail(res, 404, "Recording resource not found.", "RECORDING_NOT_FOUND"); return null; }
    if (Date.now() >= uploadDeadline(a)) { fail(res, 409, "The post-exam upload window has closed.", "UPLOAD_WINDOW_CLOSED"); return null; }
    return r;
  }

  async function register(req, res, recordingId) {
    const b = await parseJson(req);
    const valid = Number.isInteger(b.sequenceNumber) && b.sequenceNumber >= 1 && b.sequenceNumber <= SETTINGS.maxSegmentsPerRecording
      && b.contentType === "video/mp4" && Number.isInteger(b.sizeBytes) && b.sizeBytes > 0 && b.sizeBytes <= SETTINGS.maxSegmentSizeBytes
      && typeof b.sha256 === "string" && /^[0-9a-f]{64}$/i.test(b.sha256)
      && Number.isInteger(b.startedOffsetMs) && b.startedOffsetMs >= 0
      && Number.isInteger(b.durationMs) && b.durationMs > 0 && b.durationMs <= SETTINGS.maxSegmentDurationSeconds * 1000;
    if (!valid) { fail(res, 400, "Supply a valid segment sequence, MP4 content type, size, SHA-256, offset and duration.", "INVALID_SEGMENT"); return; }
    const r = writable(res, recordingId);
    if (!r) return;
    if (r.lastSequenceNumber !== null && b.sequenceNumber > r.lastSequenceNumber) {
      fail(res, 409, "The recording's final segment number has already been declared.", "RECORDING_FINALIZED"); return;
    }
    const end = Math.min(Date.now(), captureEnd(attempt()));
    if (b.startedOffsetMs + b.durationMs > end - r.startedAt + 2000) {
      fail(res, 409, "The segment falls outside the recording's allowed capture window.", "INVALID_CAPTURE_WINDOW"); return;
    }
    const sha256 = b.sha256.toLowerCase();
    let s = r.segments.get(b.sequenceNumber);
    if (s) {
      if (s.sizeBytes !== b.sizeBytes || s.sha256 !== sha256 || s.startedOffsetMs !== b.startedOffsetMs || s.durationMs !== b.durationMs) {
        fail(res, 409, "This sequence number was registered with different video metadata.", "SEGMENT_SEQUENCE_REUSED"); return;
      }
      if (s.status === "Ready") {
        ok(res, { recordingId, sequenceNumber: s.sequenceNumber, status: "Ready", uploadUrl: null, method: "PUT", requiredHeaders: {}, requiresAuthentication: false, expiresAt: null });
        return;
      }
    } else {
      const overlaps = [...r.segments.values()].some((o) => o.startedOffsetMs < b.startedOffsetMs + b.durationMs && b.startedOffsetMs < o.startedOffsetMs + o.durationMs);
      if (overlaps) { fail(res, 409, "The segment overlaps another registered segment.", "SEGMENT_TIME_OVERLAP"); return; }
      s = { sequenceNumber: b.sequenceNumber, contentType: "video/mp4", sizeBytes: b.sizeBytes, sha256, startedOffsetMs: b.startedOffsetMs,
        durationMs: b.durationMs, status: "Uploading", bytes: null, uploadExpiresAt: 0, verifiedAt: null, failureCode: null };
      r.segments.set(s.sequenceNumber, s);
    }
    s.uploadExpiresAt = Math.min(Date.now() + SETTINGS.uploadUrlLifetimeSeconds * 1000, uploadDeadline(attempt()));
    ok(res, { recordingId, sequenceNumber: s.sequenceNumber, status: s.status,
      uploadUrl: `${base}/proctoring-recordings/${recordingId}/segments/${s.sequenceNumber}/content`, method: "PUT",
      requiredHeaders: { "Content-Type": "video/mp4" }, requiresAuthentication: true, expiresAt: iso(s.uploadExpiresAt) });
  }

  async function upload(req, res, recordingId, sequenceNumber) {
    const r = writable(res, recordingId);
    if (!r) { req.resume(); return; }
    const s = r.segments.get(sequenceNumber);
    if (!s) { req.resume(); fail(res, 404, "Recording resource not found.", "RECORDING_NOT_FOUND"); return; }
    if (s.status === "Ready" || Date.now() >= s.uploadExpiresAt) {
      req.resume(); fail(res, 409, "Renew the segment upload ticket before uploading.", "UPLOAD_URL_EXPIRED"); return;
    }
    let bytes;
    try { bytes = await readBody(req, SETTINGS.maxSegmentSizeBytes); } catch { fail(res, 409, "Uploaded size does not match.", "UPLOAD_SIZE_MISMATCH"); return; }
    if (bytes.length !== s.sizeBytes) { fail(res, 409, "Uploaded size does not match.", "UPLOAD_SIZE_MISMATCH"); return; }
    if (createHash("sha256").update(bytes).digest("hex") !== s.sha256) { fail(res, 409, "Uploaded checksum does not match.", "UPLOAD_CHECKSUM_MISMATCH"); return; }
    s.bytes = bytes;
    res.writeHead(204, { "Access-Control-Allow-Origin": "*" }); res.end();
  }

  async function verify(res, recordingId, sequenceNumber) {
    const r = writable(res, recordingId);
    if (!r) return;
    const s = r.segments.get(sequenceNumber);
    if (!s) { fail(res, 404, "Recording resource not found.", "RECORDING_NOT_FOUND"); return; }
    if (s.status !== "Ready") {
      if (!s.bytes) { fail(res, 409, "Upload the segment before completing it.", "UPLOAD_NOT_FOUND"); return; }
      if (s.bytes.length < 12 || s.bytes.toString("latin1", 4, 8) !== "ftyp") {
        s.status = "Failed"; s.failureCode = "INVALID_VIDEO";
        fail(res, 409, "Upload a self-contained MP4/H.264 video without audio.", "INVALID_VIDEO"); return;
      }
      const dir = join(RECORDINGS_DIR, recordingId);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, `${sequenceNumber}.mp4`), s.bytes);
      s.status = "Ready"; s.verifiedAt = iso(); s.failureCode = null; s.bytes = null;
      console.log(`[MockBackend] Recording ${recordingId.slice(0, 8)} segment #${sequenceNumber} verified (${s.sizeBytes} bytes, ${s.durationMs} ms) → ${join(dir, `${sequenceNumber}.mp4`)}`);
    }
    ok(res, { sequenceNumber: s.sequenceNumber, status: s.status, contentType: s.contentType, expectedSizeBytes: s.sizeBytes,
      verifiedSizeBytes: s.sizeBytes, startedOffsetMs: s.startedOffsetMs, durationMs: s.durationMs, verifiedDurationMs: s.durationMs,
      verifiedAt: s.verifiedAt, failureCode: null, canDeleteLocalFile: true });
  }

  async function complete(req, res, recordingId) {
    const body = await parseJson(req);
    const last = body.lastSequenceNumber;
    if (!Number.isInteger(last) || last < 0 || last > SETTINGS.maxSegmentsPerRecording) {
      fail(res, 400, "lastSequenceNumber is outside the supported range.", "INVALID_LAST_SEQUENCE"); return;
    }
    const existing = recordings.get(recordingId);
    if (existing && existing.lastSequenceNumber !== null) {
      if (existing.lastSequenceNumber !== last) { fail(res, 409, "The final segment number cannot be changed.", "RECORDING_FINALIZED"); return; }
      ok(res, view(existing)); return;
    }
    const r = writable(res, recordingId);
    if (!r) return;
    if ([...r.segments.keys()].some((n) => n > last)) { fail(res, 409, "The final number cannot discard registered segments.", "INVALID_LAST_SEQUENCE"); return; }
    r.lastSequenceNumber = last; r.completedAt = Date.now();
    const v = view(r);
    console.log(`[MockBackend] Recording ${recordingId.slice(0, 8)} closed at #${last}: ${v.status}, missing [${v.missingSequenceNumbers.join(", ")}]`);
    sendJson(res, v.status === "Finalizing" ? 202 : 200, { success: true, message: "OK", data: v, errors: null });
  }

  /** Returns true when it answered the request. */
  async function handle(req, res, pathname, method) {
    if (pathname === "/dev/recordings" && method === "GET") {
      ok(res, { directory: RECORDINGS_DIR, recordings: [...recordings.values()].map(view) });
      return true;
    }
    let m = pathname.match(new RegExp(`^${base}/exam-attempts/([^/]+)/recordings$`));
    if (m && method === "POST") { await start(req, res, m[1]); return true; }
    if (m && method === "GET") {
      const items = [...recordings.values()].filter((r) => r.attemptId === m[1]).map(view);
      ok(res, { items, pageNumber: 1, pageSize: 20, totalCount: items.length, totalPages: items.length ? 1 : 0 });
      return true;
    }
    m = pathname.match(new RegExp(`^${base}/proctoring-recordings/([^/]+)/segments/upload-url$`));
    if (m && method === "POST") { await register(req, res, m[1]); return true; }
    m = pathname.match(new RegExp(`^${base}/proctoring-recordings/([^/]+)/segments/(\\d+)/content$`));
    if (m && method === "PUT") { await upload(req, res, m[1], Number(m[2])); return true; }
    m = pathname.match(new RegExp(`^${base}/proctoring-recordings/([^/]+)/segments/(\\d+)/complete$`));
    if (m && method === "POST") { await verify(res, m[1], Number(m[2])); return true; }
    m = pathname.match(new RegExp(`^${base}/proctoring-recordings/([^/]+)/complete$`));
    if (m && method === "POST") { await complete(req, res, m[1]); return true; }
    m = pathname.match(new RegExp(`^${base}/proctoring-recordings/([^/]+)$`));
    if (m && method === "GET") {
      const r = recordings.get(m[1]);
      if (!r) fail(res, 404, "Recording resource not found.", "RECORDING_NOT_FOUND"); else ok(res, view(r));
      return true;
    }
    return false;
  }

  return { handle, reset };
}
