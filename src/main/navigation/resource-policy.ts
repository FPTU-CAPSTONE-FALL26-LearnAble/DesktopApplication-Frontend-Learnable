import type { Policy } from "@shared/contracts/preflight";

export type NavigationRules = Policy["navigation"];
/** `app` is the privileged exam window; `resource-view` is an isolated approved-resource view. */
export type RequestContext = "app" | "resource-view";
export type Category = keyof NavigationRules;
export type Decision = { allowed: true } | { allowed: false; reason: "frame" | "scheme" | "credentials" | "unapproved" | "malformed" | "navigation" };

interface Rule { protocol: string; hostname: string; port: string; path: string; prefix: boolean }
const SECURE = new Set(["https:", "wss:"]);
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const UNSAFE_PATH = /%2e|%2f|%5c|\\/i;
/** Resource types Chromium reports to webRequest, mapped to the rule categories that may satisfy them. */
const CATEGORIES: Record<RequestContext, Record<string, Category[]>> = {
  app: {
    stylesheet: ["app"], script: ["app"], font: ["app", "resources"], image: ["app", "resources", "media"],
    media: ["media"], xhr: ["api", "authentication", "resources"], other: ["api", "authentication", "resources"],
    ping: ["api"], webSocket: ["api"],
  },
  "resource-view": {
    mainFrame: ["resources"], stylesheet: ["resources"], script: ["resources"], font: ["resources"],
    image: ["resources"], xhr: ["resources"], other: ["resources"],
  },
};

export interface ResourcePolicyOptions {
  appUrl: string;
  allowLoopbackHttp?: boolean;
  /** Development-only plain HTTP host or host:port allowlist (always empty in packaged builds). */
  allowHttpHosts?: readonly string[];
}

function isAllowedHttpHost(url: URL, httpHosts: readonly string[]): boolean {
  if (httpHosts.length === 0) return false;
  const host = url.hostname.toLowerCase();
  const port = url.port || "80";
  return httpHosts.includes(host) || httpHosts.includes(`${host}:${port}`);
}
function secure(url: URL, loopback: boolean, httpHosts: readonly string[]): boolean {
  return SECURE.has(url.protocol)
    || (["http:", "ws:"].includes(url.protocol) && ((loopback && LOOPBACK.has(url.hostname)) || isAllowedHttpHost(url, httpHosts)));
}
function parseRule(text: string, loopback: boolean, httpHosts: readonly string[]): Rule | undefined {
  try {
    if (/[?#*]/.test(text)) return undefined;
    const url = new URL(text);
    if (!secure(url, loopback, httpHosts) || url.username || url.password || !url.hostname || url.hostname.endsWith(".") || UNSAFE_PATH.test(url.pathname)) return undefined;
    return { protocol: url.protocol, hostname: url.hostname, port: url.port, path: url.pathname, prefix: url.pathname.endsWith("/") };
  } catch { return undefined; }
}
const matches = (rule: Rule, url: URL) => rule.protocol === url.protocol && rule.hostname === url.hostname && rule.port === url.port
  && (rule.prefix ? url.pathname.startsWith(rule.path) : url.pathname === rule.path);

/** Canonical URL decisions for one verified, session-locked set of rules. Nothing here is renderer-writable. */
export function createResourcePolicy(navigation: NavigationRules, options: ResourcePolicyOptions) {
  const loopback = options.allowLoopbackHttp === true;
  const httpHosts = options.allowHttpHosts ?? [];
  const rules = Object.fromEntries((Object.keys(navigation) as Category[]).map(category =>
    [category, navigation[category].map(text => parseRule(text, loopback, httpHosts)).filter((rule): rule is Rule => !!rule)])) as Record<Category, Rule[]>;
  const app = new URL(options.appUrl);
  const appDirectory = app.protocol === "file:" ? app.pathname.slice(0, app.pathname.lastIndexOf("/") + 1).toLowerCase() : "";
  const isApp = (url: URL): boolean => {
    if (app.protocol === "file:") return url.protocol === "file:" && !url.host && url.pathname.toLowerCase().startsWith(appDirectory) && !UNSAFE_PATH.test(url.pathname);
    if (!LOOPBACK.has(app.hostname) || url.hostname !== app.hostname || url.port !== app.port || url.username || url.password) return false;
    return ["http:", "ws:"].includes(url.protocol) && loopback;
  };
  return {
    check(context: RequestContext, type: string, text: string): Decision {
      if (type === "subFrame") return { allowed: false, reason: "frame" };
      let url: URL;
      try { url = new URL(text); } catch { return { allowed: false, reason: "malformed" }; }
      if (text.includes("\\")) return { allowed: false, reason: "malformed" };
      if (url.username || url.password) return { allowed: false, reason: "credentials" };
      const categories = CATEGORIES[context][type];
      if (!categories) return { allowed: false, reason: type === "mainFrame" ? "navigation" : "unapproved" };
      if (context === "app" && isApp(url)) return { allowed: true };
      if (url.protocol !== "file:" && (!secure(url, loopback, httpHosts) || !url.hostname || url.hostname.endsWith("."))) return { allowed: false, reason: "scheme" };
      if (UNSAFE_PATH.test(url.pathname)) return { allowed: false, reason: "malformed" };
      return categories.some(category => rules[category].some(rule => matches(rule, url))) ? { allowed: true } : { allowed: false, reason: "unapproved" };
    },
    /** Whether a document may open as an approved resource view. */
    canOpenResource(text: string): boolean { return this.check("resource-view", "mainFrame", text).allowed; },
  };
}
export type ResourcePolicy = ReturnType<typeof createResourcePolicy>;

/** Origin and path only: no credentials, query or fragment, bounded for audit and UI. */
export function redactUrl(text: string): string {
  let url: URL;
  try { url = new URL(text); } catch { return "invalid-url"; }
  if (!url.host && url.protocol !== "file:") return url.protocol;
  return `${url.protocol}//${url.host}${url.pathname}`.slice(0, 200);
}
