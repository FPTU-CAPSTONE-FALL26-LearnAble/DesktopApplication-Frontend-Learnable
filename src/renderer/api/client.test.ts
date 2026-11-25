import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiFailure, isFailureKind, isOutage, isOutcomeUnknown, onAuthenticationRejected, onPasswordChangeRequired, request, wasUnsent } from "./client";

const { get, renew } = vi.hoisted(() => ({ get: vi.fn(), renew: vi.fn() }));
vi.mock("@/lib/auth/tokenStore", () => ({ tokenStore: { get, renew } }));
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("HTTP secure token lookup", () => {
  it("awaits the token before fetch and sends its string value", async () => {
    let finish!: (token: string) => void;
    get.mockImplementationOnce(() => new Promise<string>((resolve) => { finish = resolve; }));
    const fetch = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const pending = request("/test", z.object({ ok: z.boolean() }));
    expect(fetch).not.toHaveBeenCalled();
    finish("test-token");
    await expect(pending).resolves.toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ headers: { Authorization: "Bearer test-token" } }));
  });
  it("does not send a request if secure storage fails", async () => {
    get.mockRejectedValueOnce(new Error("vault failed"));
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    await expect(request("/test", z.unknown())).rejects.toMatchObject({ detail: { kind: "storage" } });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("mid-session PASSWORD_CHANGE_REQUIRED", () => {
  const rejection = () => Response.json({ success: false, message: "Change your password before continuing.", data: null, errors: ["PASSWORD_CHANGE_REQUIRED"] }, { status: 403 });
  it("reports the stored token that the server refused, and still fails the request", async () => {
    const handler = vi.fn(); onPasswordChangeRequired(handler);
    get.mockResolvedValueOnce("stored-token");
    vi.stubGlobal("fetch", vi.fn(async () => rejection()));
    await expect(request("/test", z.unknown())).rejects.toMatchObject({ detail: { kind: "forbidden", code: "PASSWORD_CHANGE_REQUIRED" } });
    expect(handler).toHaveBeenCalledWith("stored-token");
  });
  it("ignores explicitly supplied tokens and other 403s", async () => {
    const handler = vi.fn(); onPasswordChangeRequired(handler);
    vi.stubGlobal("fetch", vi.fn(async () => rejection()));
    await expect(request("/test", z.unknown(), { token: "sign-in-token" })).rejects.toBeDefined();
    get.mockResolvedValueOnce("stored-token");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 403 })));
    await expect(request("/test", z.unknown())).rejects.toBeDefined();
    expect(handler).not.toHaveBeenCalled();
  });
});

describe("a request refused for expiry", () => {
  const expired = () => new Response(null, { status: 401 });
  it("asks main to renew once and retries the same request with the renewed token", async () => {
    const rejected = vi.fn(); onAuthenticationRejected(rejected);
    get.mockResolvedValueOnce("expired-token");
    renew.mockResolvedValueOnce({ kind: "renewed", accessToken: "renewed-token" });
    const fetch = vi.fn().mockResolvedValueOnce(expired()).mockResolvedValueOnce(Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetch);
    await expect(request("/answers/1", z.object({ ok: z.boolean() }), { method: "PUT", json: { revision: 2 } })).resolves.toEqual({ ok: true });
    expect(renew).toHaveBeenCalledWith("expired-token");
    expect(fetch.mock.calls.map(([, init]) => [init.method, init.headers.Authorization, init.body])).toEqual([
      ["PUT", "Bearer expired-token", JSON.stringify({ revision: 2 })],
      ["PUT", "Bearer renewed-token", JSON.stringify({ revision: 2 })],
    ]);
    expect(rejected).not.toHaveBeenCalled();
  });
  it("retries at most once and then reports the refusal as today", async () => {
    const rejected = vi.fn(); onAuthenticationRejected(rejected);
    get.mockResolvedValueOnce("expired-token");
    renew.mockResolvedValueOnce({ kind: "renewed", accessToken: "renewed-token" });
    const fetch = vi.fn(async () => expired()); vi.stubGlobal("fetch", fetch);
    await expect(request("/test", z.unknown())).rejects.toMatchObject({ detail: { kind: "unauthorized" } });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(renew).toHaveBeenCalledOnce();
    expect(rejected).toHaveBeenCalledWith("renewed-token");
  });
  it("reports the refusal when main refuses the sign-in", async () => {
    const rejected = vi.fn(); onAuthenticationRejected(rejected);
    get.mockResolvedValueOnce("expired-token");
    renew.mockResolvedValueOnce({ kind: "refused" });
    const fetch = vi.fn(async () => expired()); vi.stubGlobal("fetch", fetch);
    await expect(request("/test", z.unknown())).rejects.toMatchObject({ detail: { kind: "unauthorized" } });
    expect(fetch).toHaveBeenCalledOnce();
    expect(rejected).toHaveBeenCalledWith("expired-token");
  });
  it("fails as a connection error that was never applied, and keeps the student signed in, when renewal cannot reach the exam service", async () => {
    const rejected = vi.fn(); onAuthenticationRejected(rejected);
    get.mockResolvedValueOnce("expired-token");
    renew.mockResolvedValueOnce({ kind: "unreachable" });
    const fetch = vi.fn(async () => expired()); vi.stubGlobal("fetch", fetch);
    await expect(request("/answers/1", z.unknown(), { method: "PUT", json: { revision: 2 } })).rejects.toMatchObject({ detail: { kind: "network", unsent: true } });
    expect(fetch).toHaveBeenCalledOnce();
    expect(rejected).not.toHaveBeenCalled();
  });
  it("fails as a request that was never applied, and keeps the student signed in, while an attempt holds a refused sign-in", async () => {
    const rejected = vi.fn(); onAuthenticationRejected(rejected);
    get.mockResolvedValueOnce("expired-token");
    renew.mockResolvedValueOnce({ kind: "held" });
    const fetch = vi.fn(async () => expired()); vi.stubGlobal("fetch", fetch);
    await expect(request("/answers/1", z.unknown(), { method: "PUT", json: { revision: 2 } })).rejects.toMatchObject({ detail: { kind: "network", unsent: true } });
    expect(fetch).toHaveBeenCalledOnce();
    expect(rejected).not.toHaveBeenCalled();
  });
  it("never signs the student out when the bridge to main fails during renewal", async () => {
    const rejected = vi.fn(); onAuthenticationRejected(rejected);
    get.mockResolvedValueOnce("expired-token");
    renew.mockRejectedValueOnce(new Error("bridge failed"));
    vi.stubGlobal("fetch", vi.fn(async () => expired()));
    await expect(request("/test", z.unknown())).rejects.toMatchObject({ detail: { kind: "network", unsent: true } });
    expect(rejected).not.toHaveBeenCalled();
  });
  it("never renews for a token the caller supplied", async () => {
    const fetch = vi.fn(async () => expired()); vi.stubGlobal("fetch", fetch);
    await expect(request("/auth/me", z.unknown(), { token: "candidate-token" })).rejects.toMatchObject({ detail: { kind: "unauthorized" } });
    expect(renew).not.toHaveBeenCalled();
  });
});

describe("failure classification", () => {
  const failure = (detail: ConstructorParameters<typeof ApiFailure>[0]) => new ApiFailure(detail);
  const cases = [
    { name: "network", error: failure({ kind: "network" }), outage: true, unknown: true, unsent: false },
    { name: "unsent network", error: failure({ kind: "network", unsent: true }), outage: true, unknown: true, unsent: true },
    { name: "server 503", error: failure({ kind: "server", status: 503 }), outage: true, unknown: true, unsent: false },
    { name: "server 429", error: failure({ kind: "server", status: 429 }), outage: false, unknown: false, unsent: false },
    { name: "parse", error: failure({ kind: "parse" }), outage: false, unknown: true, unsent: false },
    { name: "unauthorized", error: failure({ kind: "unauthorized", status: 401 }), outage: false, unknown: false, unsent: false },
    { name: "conflict", error: failure({ kind: "conflict", status: 409 }), outage: false, unknown: false, unsent: false },
    { name: "not an ApiFailure", error: new Error("boom"), outage: false, unknown: false, unsent: false },
  ];
  it.each(cases)("$name", ({ error, outage, unknown, unsent }) => {
    expect(isOutage(error)).toBe(outage);
    expect(isOutcomeUnknown(error)).toBe(unknown);
    expect(wasUnsent(error)).toBe(unsent);
  });
  it("matches a kind only on an ApiFailure", () => {
    expect(isFailureKind(failure({ kind: "unauthorized" }), "unauthorized")).toBe(true);
    expect(isFailureKind(failure({ kind: "forbidden" }), "unauthorized")).toBe(false);
    expect(isFailureKind(new Error("unauthorized"), "unauthorized")).toBe(false);
  });
});
