import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { request } from "./client";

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
