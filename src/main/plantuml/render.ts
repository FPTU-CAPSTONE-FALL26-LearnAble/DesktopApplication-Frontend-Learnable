import type { PlantUmlRenderResponse } from "@shared/contracts/plantuml";

/** The setting that names the PlantUML server. Empty means no preview, and no answer leaves the computer. */
export const PLANTUML_URL_SETTING = "VITE_PLANTUML_URL";

const MAX_SVG_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 10_000;

export type PlantUmlServerCheck = { ok: true; endpoint: string } | { ok: false; problem: string | null };

/**
 * The PlantUML server root: absolute HTTPS, or HTTP only for a host on the development allowlist (always empty in a
 * packaged build). No credentials, query or fragment. An empty setting is not a problem: the preview is just off.
 */
export function checkPlantUmlServer(baseUrl: string, httpHosts: readonly string[] = []): PlantUmlServerCheck {
  const text = baseUrl.trim();
  if (!text) return { ok: false, problem: null };
  let url: URL;
  try { url = new URL(text); } catch { return { ok: false, problem: `${PLANTUML_URL_SETTING} is not an absolute URL ("${text}").` }; }
  if (url.username || url.password || url.search || url.hash) return { ok: false, problem: `${PLANTUML_URL_SETTING} must not contain credentials, a query or a fragment.` };
  const httpAllowed = httpHosts.includes(url.hostname) || httpHosts.includes(`${url.hostname}:${url.port || "80"}`);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && httpAllowed)) {
    return { ok: false, problem: `${PLANTUML_URL_SETTING} must use HTTPS (HTTP only for development hosts listed in VITE_DEV_HTTP_API_HOSTS).` };
  }
  return { ok: true, endpoint: `${text.replace(/\/+$/, "")}/svg` };
}

/**
 * Draws PlantUML source on a `plantuml/plantuml-server`, which takes the source as a POST body and answers with SVG.
 * A syntax error comes back as HTTP 400 with the message and its 0-based line in `X-PlantUML-Diagram-Error*` headers.
 * Anything else (network failure, timeout, redirect, oversized or non-SVG answer) is "unavailable".
 */
export function createPlantUmlServerRender(endpoint: string, doFetch: typeof fetch) {
  return async (source: string): Promise<PlantUmlRenderResponse> => {
    let response: Response;
    try {
      response = await doFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "text/plain; charset=utf-8" },
        body: source,
        redirect: "error",
        credentials: "omit",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return { status: "unavailable" };
    }
    if (response.ok) {
      const type = response.headers.get("Content-Type") ?? "";
      const length = Number(response.headers.get("Content-Length") ?? 0);
      if (!type.toLowerCase().startsWith("image/svg+xml") || length > MAX_SVG_BYTES) return { status: "unavailable" };
      try {
        const svg = await response.text();
        return svg.length > MAX_SVG_BYTES ? { status: "unavailable" } : { status: "ok", svg };
      } catch {
        return { status: "unavailable" };
      }
    }
    const message = response.headers.get("X-PlantUML-Diagram-Error");
    if (response.status !== 400 && !message) return { status: "unavailable" };
    const lineHeader = response.headers.get("X-PlantUML-Diagram-Error-Line");
    const line = lineHeader === null || lineHeader.trim() === "" ? NaN : Number(lineHeader);
    return { status: "error", line: Number.isInteger(line) && line >= 0 ? line + 1 : null, message: message?.trim().slice(0, 500) ?? "" };
  };
}
