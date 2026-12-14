import type { RenewalOutcome } from "@shared/contracts/auth";
import { apiResponseEnvelopeSchema } from "@shared/contracts/http";
import { checkApiRoot } from "./api-root";

/**
 * A backend call that did not produce a usable success. `http` is a definitive refusal answered by the server;
 * `ambiguous` means the outcome is unknown (network failure, timeout, server fault or unreadable body), so a
 * state-changing request may already have committed.
 */
export class BackendError extends Error {
  /**
   * `code` is the stable code a refusal answered with (its first error entry), when it matches the stable-code
   * pattern. Nothing else from a response body is ever carried (ADR 0006).
   */
  constructor(readonly kind: "http" | "ambiguous" | "config", readonly status = 0, readonly code?: string) { super(`Backend ${kind} ${status}`); this.name = "BackendError"; }
}

const STABLE_CODE = /^[A-Z][A-Z0-9_]{0,63}$/, REFUSAL_BYTES = 4096;
/** The first error entry of a refusal body, read within a small bound; anything else is never read. */
async function refusalCode(response: Response): Promise<string | undefined> {
  const reader = response.body?.getReader();
  if (!reader) return undefined;
  try {
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > REFUSAL_BYTES) return undefined;
      chunks.push(value);
    }
    const text = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
    const errors: unknown = (JSON.parse(text) as { errors?: unknown }).errors;
    const code = Array.isArray(errors) ? errors[0] : undefined;
    return typeof code === "string" && STABLE_CODE.test(code) ? code : undefined;
  } catch { return undefined; }
  finally { await reader.cancel().catch(() => {}); }
}

export interface BackendPorts {
  baseUrl: string; token(): Promise<string | null>; fetch: typeof fetch; timeoutMs?: number;
  /** Reports a refused token to the sign-in session; a renewed token is retried once. */
  refused?(token: string): Promise<RenewalOutcome>;
  /** Hosts a development build may reach over plain HTTP. Always empty in a packaged build. */
  httpHosts?: readonly string[];
}

/**
 * Main's authenticated access to the existing backend. HTTPS only (HTTP solely for development-allowlisted hosts),
 * no redirects, bounded responses; the stored sign-in is read here and is never exposed to the renderer or sent
 * anywhere but the configured API root.
 */
export function createBackendClient(ports: BackendPorts) {
  function endpoint(): string {
    const check = checkApiRoot(ports.baseUrl, ports.httpHosts);
    if (!check.ok) throw new BackendError("config");
    return check.root;
  }
  return {
    /** Validates the endpoint before the sign-in is read, then returns it. `null` means no sign-in is stored. */
    async token(): Promise<string | null> {
      endpoint();
      try { return await ports.token(); } catch { throw new BackendError("ambiguous"); }
    },
    /**
     * A request refused for expiry is renewed through the sign-in session and retried once with the renewed token.
     * A renewal that could not reach the exam service, or a refusal an attempt holds, is no answer at all, so the call
     * fails as ambiguous, never as a refusal of the sign-in.
     */
    async call(method: "GET" | "POST", path: string, token: string, maxBytes: number, signal?: AbortSignal, json?: unknown): Promise<unknown> {
      try { return await send(method, path, token, maxBytes, signal, json); }
      catch (error) {
        if (!(error instanceof BackendError && error.kind === "http" && error.status === 401) || !ports.refused || signal?.aborted) throw error;
        let outcome: RenewalOutcome;
        try { outcome = await ports.refused(token); } catch { throw error; }
        // Unreachable, or refused but held by the attempt in progress until the student signs in again: neither is an
        // answer from the exam service, so neither is service contact nor a refusal that ends anything.
        if (outcome.kind === "unreachable" || outcome.kind === "held") throw new BackendError("ambiguous");
        if (outcome.kind !== "renewed" || outcome.accessToken === token) throw error;
        return send(method, path, outcome.accessToken, maxBytes, signal, json);
      }
    },
  };
  async function send(method: "GET" | "POST", path: string, token: string, maxBytes: number, signal?: AbortSignal, json?: unknown): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ports.timeoutMs ?? 10_000);
    const abort = () => controller.abort();
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) controller.abort();
    try {
      let response: Response;
      try {
        response = await ports.fetch(`${endpoint()}${path}`, {
          method, signal: controller.signal, redirect: "error",
          headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(json === undefined ? {} : { "Content-Type": "application/json" }) },
          ...(json === undefined ? {} : { body: JSON.stringify(json) }),
        });
      } catch (error) { throw error instanceof BackendError ? error : new BackendError("ambiguous"); }
      if (!response.ok) {
        if (response.status >= 500) { await response.body?.cancel().catch(() => {}); throw new BackendError("ambiguous", response.status); }
        throw new BackendError("http", response.status, await refusalCode(response));
      }
      try {
        const text = await response.text();
        if (text.length > maxBytes) throw new Error("oversized");
        const body = apiResponseEnvelopeSchema.parse(JSON.parse(text));
        if (!body.success) throw new Error("unsuccessful");
        return body.data;
      } catch { throw new BackendError("ambiguous"); }
    } finally { clearTimeout(timer); signal?.removeEventListener("abort", abort); }
  }
}
