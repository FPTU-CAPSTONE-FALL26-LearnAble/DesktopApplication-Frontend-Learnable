// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import type { BlockedKind } from "@shared/contracts/resources";
import { createResourcePolicy } from "./resource-policy";
import { guardContents, guardSession } from "./enforcement";

const navigation = { app: [], resources: ["https://docs.learnable.test/exam/"], api: ["https://api.learnable.test/v1/"], media: [], authentication: [] };
const policy = createResourcePolicy(navigation, { appUrl: "file:///app/out/renderer/index.html" });

function fakes(context: "app" | "resource-view", restricted = true) {
  const contents = Object.assign(new EventEmitter(), {
    openHandler: undefined as undefined | ((d: { url: string }) => { action: string }),
    setWindowOpenHandler(fn: (d: { url: string }) => { action: string }) { this.openHandler = fn; },
  });
  const session = Object.assign(new EventEmitter(), {
    request: undefined as undefined | ((d: { url: string; resourceType: string }, cb: (r: { cancel: boolean }) => void) => void),
    webRequest: { onBeforeRequest(fn: never) { session.request = fn; } },
    permissionRequest: undefined as undefined | ((wc: unknown, p: string, cb: (ok: boolean) => void) => void),
    permissionCheck: undefined as undefined | (() => boolean),
    setPermissionRequestHandler(fn: never) { this.permissionRequest = fn; },
    setPermissionCheckHandler(fn: never) { this.permissionCheck = fn; },
  });
  const blocked: [BlockedKind, string][] = [];
  const options = { context, restricted: () => restricted, policy: () => policy, report: (kind: BlockedKind, url: string) => { blocked.push([kind, url]); } };
  guardContents(contents as never, options);
  guardSession(session as never, options);
  const navigate = (event: string, url: string, isMainFrame = true) => {
    const e = { url, isMainFrame, preventDefault: vi.fn() };
    contents.emit(event, e, url, false, isMainFrame);
    return e.preventDefault.mock.calls.length === 1;
  };
  const load = (url: string, resourceType = "xhr") => new Promise<boolean>(resolve => session.request!({ url, resourceType }, r => resolve(r.cancel)));
  return { contents, session, blocked, navigate, load };
}

describe("restricted exam window", () => {
  it("cancels every document navigation, redirect and frame", () => {
    const f = fakes("app");
    expect(f.navigate("will-navigate", "https://docs.learnable.test/exam/a?token=s")).toBe(true);
    expect(f.navigate("will-redirect", "https://evil.example/")).toBe(true);
    expect(f.navigate("will-frame-navigate", "https://docs.learnable.test/exam/a", false)).toBe(true);
    expect(f.blocked.map(b => b[0])).toEqual(["navigation", "redirect", "frame"]);
  });
  it("denies popups without launching anything", () => {
    const f = fakes("app");
    expect(f.contents.openHandler!({ url: "https://example.com/help" })).toEqual({ action: "deny" });
    expect(f.blocked).toEqual([["popup", "https://example.com/help"]]);
  });
  it("applies the verified policy to requests including redirect hops", async () => {
    const f = fakes("app");
    expect(await f.load("https://api.learnable.test/v1/exams")).toBe(false);
    expect(await f.load("https://api.learnable.test.evil.example/v1/exams")).toBe(true);
    expect(await f.load("https://elsewhere.example/hop")).toBe(true);
    expect(await f.load("https://docs.learnable.test/exam/a", "subFrame")).toBe(true);
    expect(f.blocked.map(b => b[0])).toEqual(["request", "request", "frame"]);
  });
  it("cancels downloads", () => {
    const f = fakes("app");
    const e = { preventDefault: vi.fn() };
    f.session.emit("will-download", e, { cancel: vi.fn(), getURL: () => "https://x.example/f.exe" });
    expect(e.preventDefault).toHaveBeenCalled();
    expect(f.blocked[0][0]).toBe("download");
  });
  it("leaves ordinary behavior alone when not restricted", async () => {
    const f = fakes("app", false);
    expect(f.navigate("will-navigate", "https://elsewhere.example/")).toBe(false);
    expect(await f.load("https://elsewhere.example/")).toBe(false);
    expect(f.blocked).toEqual([]);
  });
});

describe("approved resource view", () => {
  it("allows only approved document navigation and redirects", () => {
    const f = fakes("resource-view");
    expect(f.navigate("will-navigate", "https://docs.learnable.test/exam/next")).toBe(false);
    expect(f.navigate("will-redirect", "https://docs.learnable.test/exam/next")).toBe(false);
    expect(f.navigate("will-navigate", "https://docs.learnable.test.evil.example/exam/")).toBe(true);
    expect(f.navigate("will-redirect", "https://evil.example/")).toBe(true);
    expect(f.navigate("will-frame-navigate", "https://docs.learnable.test/exam/x", false)).toBe(true);
  });
  it("is restricted regardless of the app's state, with no popups, downloads or permissions", async () => {
    const f = fakes("resource-view", false);
    expect(f.navigate("will-navigate", "https://evil.example/")).toBe(true);
    expect(await f.load("https://api.learnable.test/v1/x")).toBe(true);
    expect(await f.load("https://docs.learnable.test/exam/app.js", "script")).toBe(false);
    expect(f.contents.openHandler!({ url: "https://docs.learnable.test/exam/" })).toEqual({ action: "deny" });
    const e = { preventDefault: vi.fn() };
    f.session.emit("will-download", e, {});
    expect(e.preventDefault).toHaveBeenCalled();
    const grant = vi.fn();
    f.session.permissionRequest!({}, "media", grant);
    expect(grant).toHaveBeenCalledWith(false);
    expect(f.session.permissionCheck!()).toBe(false);
  });
});
