import { envelopeSchema, type ExamScope } from "@shared/contracts/preflight";

/**
 * Isolated development fixture only. The desktop has no backend policy endpoint: real schedules are reviewed against a
 * local policy that Electron main builds itself. Production builds never retrieve a policy document.
 */
export class PolicyUnavailableError extends Error {
  constructor() { super("Policy unavailable"); this.name = "PolicyUnavailableError"; }
}

/** HTTP transport only. Main verifies all authority. No caller-supplied issuer URL. */
export async function retrievePolicy(scope: ExamScope) {
  if (!(import.meta.env.DEV && import.meta.env.VITE_POLICY_FIXTURE === "true")) throw new PolicyUnavailableError();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    let response: Response;
    try {
      response = await fetch(`http://127.0.0.1:4319/policy?${new URLSearchParams(scope)}`, { signal: controller.signal, cache: "no-store", redirect: "error" });
    } catch { throw new PolicyUnavailableError(); }
    if (!response.ok || !response.body) { await response.body?.cancel(); throw new PolicyUnavailableError(); }
    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0, text = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 32768) throw new Error("Oversized policy response");
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally { await reader.cancel(); }
    return envelopeSchema.parse(JSON.parse(text));
  } finally { clearTimeout(timeout); }
}
