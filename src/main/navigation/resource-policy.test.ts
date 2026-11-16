// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createResourcePolicy, redactUrl } from "./resource-policy";

const navigation = {
  app: ["https://cdn.learnable.test/assets/"],
  resources: ["https://docs.learnable.test/exam/", "https://models.learnable.test/gesture.task"],
  api: ["https://api.learnable.test:8443/v1/", "wss://rt.learnable.test/socket"],
  media: ["https://media.learnable.test/"],
  authentication: ["https://login.learnable.test/oauth/"],
};
const policy = createResourcePolicy(navigation, { appUrl: "file:///C:/app/out/renderer/index.html" });
const ok = (context: "app" | "resource-view", type: string, url: string) => policy.check(context, type, url).allowed;

describe("approved resources", () => {
  it.each([
    ["app", "xhr", "https://api.learnable.test:8443/v1/exams?x=1"],
    ["app", "webSocket", "wss://rt.learnable.test/socket"],
    ["app", "media", "https://media.learnable.test/clip.mp3"],
    ["app", "image", "https://media.learnable.test/pic.png"],
    ["app", "xhr", "https://models.learnable.test/gesture.task"],
    ["app", "script", "https://cdn.learnable.test/assets/app.js"],
    ["app", "xhr", "https://login.learnable.test/oauth/token"],
    ["app", "script", "file:///C:/app/out/renderer/assets/index.js"],
    ["resource-view", "mainFrame", "https://docs.learnable.test/exam/guide.html"],
    ["resource-view", "font", "https://models.learnable.test/gesture.task"],
  ] as const)("allows %s %s %s", (context, type, url) => expect(ok(context, type, url)).toBe(true));
});

describe("attacks", () => {
  it.each([
    ["host suffix", "https://api.learnable.test.evil.example/v1/"],
    ["host prefix", "https://evilapi.learnable.test/v1/"],
    ["path prefix without boundary", "https://api.learnable.test:8443/v1evil"],
    ["wrong port", "https://api.learnable.test/v1/exams"],
    ["http downgrade", "http://api.learnable.test:8443/v1/exams"],
    ["credentials", "https://user:pw@api.learnable.test:8443/v1/exams"],
    ["userinfo host trick", "https://api.learnable.test:8443@evil.example/v1/"],
    ["dot segments out", "https://api.learnable.test:8443/v1/../admin"],
    ["encoded slash", "https://api.learnable.test:8443/v1/..%2fadmin"],
    ["encoded dot", "https://api.learnable.test:8443/v1/%2e%2e/admin"],
    ["backslash", "https://api.learnable.test:8443/v1/..\\admin"],
    ["trailing dot host", "https://api.learnable.test.:8443/v1/"],
    ["exact path with suffix", "https://models.learnable.test/gesture.task/x"],
    ["javascript", "javascript:alert(1)"],
    ["ftp", "ftp://api.learnable.test/v1/"],
    ["custom scheme", "ms-settings:privacy"],
    ["file elsewhere", "file:///C:/Windows/win.ini"],
    ["malformed", "not a url"],
  ])("denies %s", (_n, url) => expect(ok("app", "xhr", url)).toBe(false));
  it("denies frames everywhere and cross-category use", () => {
    expect(ok("app", "subFrame", "https://docs.learnable.test/exam/a")).toBe(false);
    expect(ok("resource-view", "subFrame", "https://docs.learnable.test/exam/a")).toBe(false);
    expect(ok("app", "mainFrame", "https://docs.learnable.test/exam/a")).toBe(false);
    expect(ok("app", "xhr", "https://docs.learnable.test/exam/a")).toBe(true); // resources may be fetched, not navigated
    expect(ok("app", "media", "https://api.learnable.test:8443/v1/x")).toBe(false);
    expect(ok("app", "webSocket", "wss://models.learnable.test/gesture.task")).toBe(false);
    expect(ok("resource-view", "xhr", "https://api.learnable.test:8443/v1/x")).toBe(false);
  });
  it("ignores unsafe or malformed rules rather than widening", () => {
    const bad = createResourcePolicy({ app: ["*", "https://*.x.test/", "https://a.test/?q=1", "https://u:p@a.test/", "http://b.test/"], resources: [], api: [], media: [], authentication: [] }, { appUrl: "file:///a/index.html" });
    for (const url of ["https://a.test/", "https://x.test/", "https://sub.x.test/", "http://b.test/"]) expect(bad.check("app", "script", url).allowed).toBe(false);
  });
  it("allows loopback http only when explicitly enabled", () => {
    const rules = { ...navigation, api: ["http://127.0.0.1:4319/"] };
    expect(createResourcePolicy(rules, { appUrl: "file:///a/index.html" }).check("app", "xhr", "http://127.0.0.1:4319/p").allowed).toBe(false);
    expect(createResourcePolicy(rules, { appUrl: "file:///a/index.html", allowLoopbackHttp: true }).check("app", "xhr", "http://127.0.0.1:4319/p").allowed).toBe(true);
  });
  it("allows plain http API hosts only when explicitly allowlisted", () => {
    const rules = { ...navigation, api: ["http://10.0.0.5:8080/api/v1/"] };
    expect(createResourcePolicy(rules, { appUrl: "http://localhost:5173/", allowLoopbackHttp: true }).check("app", "xhr", "http://10.0.0.5:8080/api/v1/exam-attempts/1").allowed).toBe(false);
    const dev = createResourcePolicy(rules, { appUrl: "http://localhost:5173/", allowLoopbackHttp: true, allowHttpHosts: ["10.0.0.5:8080"] });
    expect(dev.check("app", "xhr", "http://10.0.0.5:8080/api/v1/exam-attempts/1").allowed).toBe(true);
    expect(dev.check("app", "xhr", "http://10.0.0.6:8080/api/v1/exam-attempts/1").allowed).toBe(false);
    expect(dev.check("app", "xhr", "http://10.0.0.5:9090/api/v1/exam-attempts/1").allowed).toBe(false);
  });
  it("allows the exact development app origin", () => {
    const dev = createResourcePolicy(navigation, { appUrl: "http://localhost:5173/", allowLoopbackHttp: true });
    expect(dev.check("app", "script", "http://localhost:5173/src/main.tsx").allowed).toBe(true);
    expect(dev.check("app", "webSocket", "ws://localhost:5173/").allowed).toBe(true);
    expect(dev.check("app", "script", "http://localhost:5174/x.js").allowed).toBe(false);
  });
});

describe("redaction", () => {
  it("removes credentials, query and fragment", () => {
    expect(redactUrl("https://u:p@a.test/path/x?token=s#frag")).toBe("https://a.test/path/x");
    expect(redactUrl("garbage?token=s")).toBe("invalid-url");
    expect(redactUrl("javascript:alert(1)")).toBe("javascript:");
    expect(redactUrl(`https://a.test/${"x".repeat(500)}`).length).toBeLessThanOrEqual(200);
  });
});
