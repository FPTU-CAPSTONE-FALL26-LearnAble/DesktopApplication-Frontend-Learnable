import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { onPasswordChangeRequired, request } from "./client";

const get = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/tokenStore", () => ({ tokenStore: { get } }));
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
