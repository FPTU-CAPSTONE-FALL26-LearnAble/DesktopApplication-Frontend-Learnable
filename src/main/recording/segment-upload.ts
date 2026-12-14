import { segmentUploadTicketSchema } from "@shared/contracts/recording";
import type { SegmentUploadFailure, SegmentUploadRequest, SegmentUploadResult } from "@shared/contracts/recording-upload";
import { BackendError } from "../preflight/backend-client";

export interface SegmentUploadPorts {
  /** Main's signed-in access to the exam service (createBackendClient). */
  backend: {
    token(): Promise<string | null>;
    call(method: "POST", path: string, token: string, maxBytes: number, signal?: AbortSignal, json?: unknown): Promise<unknown>;
  };
  /** A private session's fetch, outside the exam window's request rules. */
  storageFetch: typeof fetch;
  /** Hosts a development build may reach over plain HTTP. Always empty in a packaged build. */
  httpHosts?: readonly string[];
  timeoutMs?: number;
  /** Development only: why a segment was not sent. */
  log?(...parts: unknown[]): void;
}

const TICKET_BYTES = 64 * 1024;
/**
 * Headers the network stack sets from the request itself. Electron's main-process fetch refuses a request that sets
 * them (net::ERR_INVALID_ARGUMENT), unlike a page's fetch, which drops them. The body is checked against the declared
 * size beforehand, so the length Electron sends is the one the presigned URL was signed for.
 */
const STACK_HEADERS = new Set(["content-length", "host", "connection", "transfer-encoding", "expect"]);

function fromBackend(error: unknown): SegmentUploadFailure {
  if (!(error instanceof BackendError)) return { kind: "network" };
  if (error.kind !== "http") return error.status >= 500 ? { kind: "server", status: error.status } : { kind: "network" };
  const { status, code } = error;
  const extra = { status, ...(code ? { code } : {}) };
  if (status === 400) return { kind: "validation", ...extra };
  if (status === 401) return { kind: "unauthorized", ...extra };
  if (status === 403) return { kind: "forbidden", ...extra };
  if (status === 404) return { kind: "not_found", ...extra };
  if (status === 409) return { kind: "conflict", ...extra };
  return { kind: "server", ...extra };
}

/** HTTPS only (plain HTTP solely for development-allowlisted hosts), and never a URL carrying credentials. */
function storageTarget(url: string, httpHosts: readonly string[]): URL | null {
  let target: URL;
  try { target = new URL(url); } catch { return null; }
  if (target.username || target.password) return null;
  if (target.protocol === "https:") return target;
  const port = target.port || "80";
  return target.protocol === "http:" && (httpHosts.includes(target.hostname) || httpHosts.includes(`${target.hostname}:${port}`)) ? target : null;
}

/**
 * Sends one camera segment to presigned storage on the exam window's behalf. Main registers the segment itself (the
 * same metadata renews the ticket, so this is safe after the renderer's own registration) and PUTs the bytes only to
 * the address the exam service answered with: the exam window cannot make main send anything anywhere else.
 */
export function createSegmentUploader(ports: SegmentUploadPorts) {
  const httpHosts = ports.httpHosts ?? [];
  return async function upload({ recordingId, segment, bytes }: SegmentUploadRequest, signal?: AbortSignal): Promise<SegmentUploadResult> {
    if (bytes.byteLength !== segment.sizeBytes) return { ok: false, failure: { kind: "validation", code: "UPLOAD_SIZE_MISMATCH" } };
    let ticket;
    try {
      const token = await ports.backend.token();
      if (!token) return { ok: false, failure: { kind: "unauthorized" } };
      const data = await ports.backend.call("POST", `/proctoring-recordings/${encodeURIComponent(recordingId)}/segments/upload-url`,
        token, TICKET_BYTES, signal, segment);
      const parsed = segmentUploadTicketSchema.safeParse(data);
      if (!parsed.success) return { ok: false, failure: { kind: "network" } };
      ticket = parsed.data;
    } catch (error) { ports.log?.(`segment ${segment.sequenceNumber}: registration failed`, String(error)); return { ok: false, failure: fromBackend(error) }; }

    if (ticket.status === "Ready" || !ticket.uploadUrl) return { ok: true };
    // The exam service's own storage takes the sign-in and lives under the API root, which the exam window reaches.
    if (ticket.requiresAuthentication) return { ok: false, failure: { kind: "validation", code: "NOT_PRESIGNED" } };
    const target = storageTarget(ticket.uploadUrl, httpHosts);
    if (!target || !["PUT", "POST"].includes(ticket.method.toUpperCase())) return { ok: false, failure: { kind: "server", status: 0 } };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ports.timeoutMs ?? 120_000);
    const abort = () => controller.abort();
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) controller.abort();
    try {
      let response: Response;
      try {
        response = await ports.storageFetch(target.href, {
          method: ticket.method.toUpperCase(), body: bytes,
          headers: Object.fromEntries(Object.entries(ticket.requiredHeaders).filter(([name]) => !STACK_HEADERS.has(name.toLowerCase()))),
          redirect: "error", credentials: "omit", signal: controller.signal,
        });
      } catch (error) { ports.log?.(`segment ${segment.sequenceNumber}: storage request failed`, String(error)); return { ok: false, failure: { kind: "network" } }; }
      await response.body?.cancel().catch(() => {});
      if (response.ok) return { ok: true };
      const status = response.status;
      ports.log?.(`segment ${segment.sequenceNumber}: storage answered ${status}`);
      if (status === 403) return { ok: false, failure: { kind: "forbidden", status } };
      if (status === 400) return { ok: false, failure: { kind: "validation", status } };
      return { ok: false, failure: { kind: "server", status } };
    } finally { clearTimeout(timer); signal?.removeEventListener("abort", abort); }
  };
}
export type SegmentUploader = ReturnType<typeof createSegmentUploader>;
