import { apiResponseEnvelopeSchema } from "@shared/contracts/http";

/**
 * A backend call that did not produce a usable success. `http` is a definitive refusal answered by the server;
 * `ambiguous` means the outcome is unknown (network failure, timeout, server fault or unreadable body), so a
 * state-changing request may already have committed.
 */
export class BackendError extends Error {
  constructor(readonly kind: "http" | "ambiguous" | "config", readonly status = 0) { super(`Backend ${kind} ${status}`); this.name = "BackendError"; }
}

export interface BackendPorts { baseUrl: string; token(): Promise<string | null>; fetch: typeof fetch; timeoutMs?: number }

/**
 * Main's authenticated HTTPS access to the existing backend. HTTPS only, no redirects, bounded responses; the stored
 * sign-in is read here and is never exposed to the renderer or sent anywhere but the configured API root.
 */
export function createBackendClient(ports: BackendPorts) {
  function endpoint(): string {
    let url: URL;
    try { url = new URL(ports.baseUrl); } catch { throw new BackendError("config"); }
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw new BackendError("config");
    return ports.baseUrl.replace(/\/+$/, "");
  }
  return {
    /** Validates the endpoint before the sign-in is read, then returns it. `null` means no sign-in is stored. */
    async token(): Promise<string | null> {
      endpoint();
      try { return await ports.token(); } catch { throw new BackendError("ambiguous"); }
    },
    async call(method: "GET" | "POST", path: string, token: string, maxBytes: number, signal?: AbortSignal): Promise<unknown> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), ports.timeoutMs ?? 10_000);
      const abort = () => controller.abort();
      signal?.addEventListener("abort", abort, { once: true });
      if (signal?.aborted) controller.abort();
      try {
        let response: Response;
        try {
          response = await ports.fetch(`${endpoint()}${path}`, { method, signal: controller.signal, redirect: "error", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
        } catch (error) { throw error instanceof BackendError ? error : new BackendError("ambiguous"); }
        if (!response.ok) {
          await response.body?.cancel().catch(() => {});
          throw new BackendError(response.status >= 500 ? "ambiguous" : "http", response.status);
        }
        try {
          const text = await response.text();
          if (text.length > maxBytes) throw new Error("oversized");
          const body = apiResponseEnvelopeSchema.parse(JSON.parse(text));
          if (!body.success) throw new Error("unsuccessful");
          return body.data;
        } catch { throw new BackendError("ambiguous"); }
      } finally { clearTimeout(timer); signal?.removeEventListener("abort", abort); }
    },
  };
}
