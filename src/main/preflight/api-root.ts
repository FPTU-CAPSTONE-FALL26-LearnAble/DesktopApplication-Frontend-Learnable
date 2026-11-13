/** The development setting that names hosts main may reach over plain HTTP. Compiled out of packaged builds. */
export const HTTP_HOSTS_SETTING = "VITE_DEV_HTTP_API_HOSTS";

const HOST = /^[a-z0-9.-]+(:\d{1,5})?$|^\[[0-9a-f:.]+\](:\d{1,5})?$/;

/** Allowlist entries are bare `host` (any port) or `host:port`, comma or space separated. Anything else is dropped. */
export function parseHttpHosts(value: string | undefined): string[] {
  return (value ?? "").split(/[\s,]+/).map(entry => entry.trim().toLowerCase()).filter(entry => HOST.test(entry));
}

export type ApiRootCheck = { ok: true; root: string } | { ok: false; problem: string };

/**
 * The single rule for main's API root: absolute HTTPS, or HTTP only for a host on the development allowlist (always
 * empty in a packaged build). No credentials, query or fragment.
 */
export function checkApiRoot(baseUrl: string, httpHosts: readonly string[] = []): ApiRootCheck {
  const text = baseUrl.trim();
  if (!text) return { ok: false, problem: "VITE_API_BASE_URL is not set. Main needs an absolute HTTPS API root, for example https://exam.example.edu/api/v1." };
  let url: URL;
  try { url = new URL(text); } catch {
    return { ok: false, problem: `VITE_API_BASE_URL is relative ("${text}"). Main needs an absolute HTTPS API root; a relative root only works for the exam window with the simulator on.` };
  }
  if (url.username || url.password || url.search || url.hash) return { ok: false, problem: "VITE_API_BASE_URL must not contain credentials, a query or a fragment." };
  // `URL.host` omits the default port, so `host:80` is matched explicitly.
  if (url.protocol === "http:" && !httpHosts.includes(url.hostname) && !httpHosts.includes(`${url.hostname}:${url.port || "80"}`)) {
    return { ok: false, problem: `VITE_API_BASE_URL uses HTTP for ${url.host}, which is not allowed. A packaged build needs HTTPS; a development build accepts HTTP only for hosts listed in ${HTTP_HOSTS_SETTING}.` };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, problem: `VITE_API_BASE_URL must use HTTPS, not ${url.protocol.replace(/:$/, "")}.` };
  return { ok: true, root: text.replace(/\/+$/, "") };
}

/**
 * What to report at startup about the configured API root, or `null` when there is nothing to report. With the
 * simulator on, a relative root is expected (the exam window's simulated network uses it); an absolute one is still
 * checked so a disallowed HTTP host is not discovered later as "unavailable".
 */
export function apiRootProblem(baseUrl: string, options: { simulator: boolean; httpHosts: readonly string[] }): string | null {
  const check = checkApiRoot(baseUrl, options.httpHosts);
  if (check.ok) return null;
  if (options.simulator && !/^[a-z][a-z0-9+.-]*:/i.test(baseUrl.trim())) return null;
  return check.problem;
}

/** Content-Security-Policy `connect-src` sources that let a development exam window reach the allowlisted hosts. */
export function httpConnectSources(httpHosts: readonly string[]): string[] {
  return httpHosts.map(host => /:\d+$/.test(host) ? `http://${host}` : `http://${host}:*`);
}
