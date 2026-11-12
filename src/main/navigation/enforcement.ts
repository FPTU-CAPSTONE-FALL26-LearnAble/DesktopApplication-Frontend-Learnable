import type { BlockedKind } from "@shared/contracts/resources";
import { type RequestContext, type ResourcePolicy } from "./resource-policy";

export interface GuardOptions {
  context: RequestContext;
  /** Resource views are always restricted; the privileged window only while a restriction session is held. */
  restricted(): boolean;
  policy(): ResourcePolicy;
  report(kind: BlockedKind, url: string): void;
  /** Ordinary non-restricted behavior for popups (the privileged window only). */
  unrestrictedPopup?(url: string): void;
}
interface NavigationEvent { preventDefault(): void; url?: string; isMainFrame?: boolean }
interface GuardedContents {
  on(event: string, listener: (event: NavigationEvent, url: string, ...rest: unknown[]) => void): unknown;
  setWindowOpenHandler(handler: (details: { url: string }) => { action: "deny" }): void;
}
interface GuardedSession {
  on(event: "will-download", listener: (event: { preventDefault(): void }, item: { cancel?(): void; getURL?(): string }) => void): unknown;
  webRequest: { onBeforeRequest(listener: (details: { url: string; resourceType: string }, callback: (response: { cancel: boolean }) => void) => void): void };
  setPermissionRequestHandler(handler: (contents: unknown, permission: string, callback: (granted: boolean) => void) => void): void;
  setPermissionCheckHandler(handler: () => boolean): void;
}
const active = (options: GuardOptions) => options.context === "resource-view" || options.restricted();

/** Document-level rules. The privileged window never changes document while restricted; views follow `resources`. */
export function guardContents(contents: GuardedContents, options: GuardOptions): void {
  const document = (kind: "navigation" | "redirect") => (event: NavigationEvent, url: string, _inPlace?: unknown, isMainFrame?: unknown) => {
    if (!active(options) || (event.isMainFrame ?? isMainFrame) === false) return;
    if (options.context === "resource-view" && options.policy().check("resource-view", "mainFrame", url).allowed) return;
    event.preventDefault();
    options.report(kind, url);
  };
  contents.on("will-navigate", document("navigation"));
  contents.on("will-redirect", document("redirect"));
  contents.on("will-frame-navigate", (event, url) => {
    if (!active(options) || event.isMainFrame !== false) return;
    event.preventDefault();
    options.report("frame", url);
  });
  // Popups are never created and the system browser is never launched.
  contents.setWindowOpenHandler(({ url }) => {
    if (active(options)) options.report("popup", url);
    else options.unrestrictedPopup?.(url);
    return { action: "deny" };
  });
}

/** Request, download and permission rules, enforced in the main-owned Chromium session. */
export function guardSession(session: GuardedSession, options: GuardOptions): void {
  // Chromium reports each redirect hop as a new request, so unauthorized redirects are cancelled here too.
  session.webRequest.onBeforeRequest((details, callback) => {
    if (!active(options)) return callback({ cancel: false });
    const decision = options.policy().check(options.context, details.resourceType, details.url);
    if (decision.allowed) return callback({ cancel: false });
    options.report(details.resourceType === "subFrame" ? "frame" : "request", details.url);
    callback({ cancel: true });
  });
  session.on("will-download", (event, item) => {
    if (!active(options)) return;
    event.preventDefault();
    try { item.cancel?.(); } catch { /* The download was already refused. */ }
    options.report("download", item.getURL?.() ?? "");
  });
  // Only the privileged window's session carries the app's camera/speaker grants (configured elsewhere).
  if (options.context === "resource-view") {
    session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.setPermissionCheckHandler(() => false);
  }
}
