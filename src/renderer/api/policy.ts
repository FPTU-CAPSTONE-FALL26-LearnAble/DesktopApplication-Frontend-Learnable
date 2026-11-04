import { envelopeSchema, type PolicyScope } from "@shared/contracts/preflight";
import { tokenStore } from "@/lib/auth/tokenStore";

/** HTTP transport only. Main verifies all authority. No caller-supplied issuer URL. */
export async function retrievePolicy(scope: PolicyScope) {
  const token = await tokenStore.get();
  const query = new URLSearchParams(scope);
  const endpoint = import.meta.env.DEV && import.meta.env.VITE_POLICY_FIXTURE === "true"
    ? "http://127.0.0.1:4319/policy"
    : `${import.meta.env.VITE_API_BASE_URL ?? "/api/v1"}/exam-policy`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(`${endpoint}?${query}`, { signal: controller.signal, cache: "no-store", redirect: "error", headers: endpoint.startsWith("http://127.0.0.1:4319/") ? {} : token ? { Authorization: `Bearer ${token}` } : {} });
    if (!response.ok || !response.body) throw new Error("Policy service unavailable");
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
