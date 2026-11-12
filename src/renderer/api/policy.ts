import { envelopeSchema, isScheduleScope, type PolicyScope } from "@shared/contracts/preflight";
import { tokenStore } from "@/lib/auth/tokenStore";

/** Why the service declined to hand out a policy. Carries no response body: refusals contain no policy evidence. */
export class PolicyUnavailableError extends Error {
  constructor(readonly kind: "ineligible" | "not-found" | "unauthorized" | "unavailable") {
    super(`Policy ${kind}`);
    this.name = "PolicyUnavailableError";
  }
}

function failure(status: number) {
  if (status === 409) return new PolicyUnavailableError("ineligible");
  if (status === 404) return new PolicyUnavailableError("not-found");
  if (status === 401 || status === 403) return new PolicyUnavailableError("unauthorized");
  return new PolicyUnavailableError("unavailable");
}

/** HTTP transport only. Main verifies all authority. No caller-supplied issuer URL. */
export async function retrievePolicy(scope: PolicyScope) {
  const token = await tokenStore.get();
  const base = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";
  // Schedule policies come from the authenticated backend. Candidate and enrollment are never sent: the backend resolves them from the sign-in.
  const schedule = isScheduleScope(scope);
  const fixture = !schedule && import.meta.env.DEV && import.meta.env.VITE_POLICY_FIXTURE === "true";
  const url = schedule
    ? `${base}/me/exam-schedules/${encodeURIComponent(scope.scheduleId)}/exam-policy`
    : `${fixture ? "http://127.0.0.1:4319/policy" : `${base}/exam-policy`}?${new URLSearchParams(scope)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    let response: Response;
    try {
      response = await fetch(url, { signal: controller.signal, cache: "no-store", redirect: "error", headers: fixture ? {} : token ? { Authorization: `Bearer ${token}` } : {} });
    } catch { throw new PolicyUnavailableError("unavailable"); }
    if (!response.ok) { await response.body?.cancel(); throw failure(response.status); }
    if (!response.body) throw new PolicyUnavailableError("unavailable");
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
