import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authProvider, wireResponse } from "./authProviderFixtures";
import { currentUser, login } from "./auth";
import { request } from "./client";
import { z } from "zod";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(authProvider.capturedAt);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("authentication against backend test-host cases", () => {
  for (const sample of authProvider.cases) {
    it(`consumes ${sample.name} with the provider's request and role`, async () => {
      const fetcher = vi.fn().mockResolvedValueOnce(wireResponse(sample.login)).mockResolvedValueOnce(wireResponse(sample.me));
      vi.stubGlobal("fetch", fetcher);
      if (!sample.name.startsWith("Student")) {
        await expect(login(sample.login.body)).rejects.toMatchObject({ detail: { kind: "forbidden", status: 403 } });
        // /me must independently refuse non-student identity, including on restart.
        fetcher.mockReset().mockResolvedValueOnce(wireResponse(sample.me));
        await expect(currentUser("provider-test-token")).rejects.toMatchObject({ detail: { kind: "forbidden" } });
        return;
      }
      const result = await login(sample.login.body);
      expect(fetcher.mock.calls[0][0]).toContain(sample.login.path);
      expect(fetcher.mock.calls[0][1]).toMatchObject({ method: sample.login.method, body: JSON.stringify(sample.login.body) });
      expect(fetcher.mock.calls[0][1].headers.Authorization).toBeUndefined();
      const user = await currentUser(result.accessToken, result.universityId);
      expect(fetcher.mock.calls[1][0]).toContain(sample.me.path);
      expect(fetcher.mock.calls[1][1].headers.Authorization).toBe(sample.me.authorization);
      const identity = z.object({ data: z.object({ userId: z.string(), fullName: z.string(), email: z.string() }) }).parse(sample.me.response).data;
      expect(user).toEqual({ id: identity.userId, fullName: identity.fullName, email: identity.email, role: "student" });
      // The issued refresh token is handed to main's sign-in session, which renews with it.
      expect(result.refreshToken).toBe((sample.login.response as { data: { refreshToken: string } }).data.refreshToken);
      expect(Date.parse(result.accessTokenExpiresAt)).toBeGreaterThan(Date.now());
    });
  }

  for (const sample of authProvider.failures) {
    it(`preserves ${sample.name} status`, async () => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(wireResponse(sample)));
      const operation = sample.path === "/auth/login" ? login(sample.body!) : currentUser("invalid-test-token");
      await expect(operation).rejects.toMatchObject({ detail: { status: sample.status, kind: sample.status === 400 ? "validation" : "unauthorized" } });
    });
  }

  it.each([
    ["envelope", { success: true, data: {} }],
    ["identity", { success: true, message: "ok", errors: null, data: { userId: "student" } }],
    ["failed success envelope", { success: false, message: "failed", errors: null, data: null }],
  ])("rejects malformed %s", async (_name, response) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(response)));
    await expect(currentUser("test-token")).rejects.toMatchObject({ detail: { kind: "parse", status: 200 } });
  });

  it("keeps the student code the exam service sends with the identity", async () => {
    const sample = authProvider.cases.find(c => c.name.startsWith("Student"))!;
    const me = sample.me.response as { data: Record<string, unknown> };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ...me, data: { ...me.data, userCode: " SE1234 " } })));
    await expect(currentUser("test-token")).resolves.toMatchObject({ userCode: "SE1234" });
  });

  it("does not conflate a lost connection with invalid credentials", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    await expect(login(authProvider.cases[0].login.body)).rejects.toMatchObject({ detail: { kind: "network" } });
  });

  it("rejects an expired provider token response", async () => {
    vi.setSystemTime(new Date(authProvider.capturedAt).getTime() + 2 * 60 * 60 * 1000);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(wireResponse(authProvider.cases[0].login)));
    await expect(login(authProvider.cases[0].login.body)).rejects.toMatchObject({ detail: { kind: "unauthorized", code: "expired_token" } });
  });

  it("preserves stable error codes and details at the transport seam", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ success: false, message: "Validation failed", data: null, errors: ["VALIDATION_FAILED", "Identifier is required"] }, { status: 400 })));
    await expect(request("/auth/login", z.unknown(), { token: null, envelope: true })).rejects.toMatchObject({ detail: { status: 400, code: "VALIDATION_FAILED", errors: ["VALIDATION_FAILED", "Identifier is required"] } });
  });
});

describe("accounts that must change their password", () => {
  const withFlag = (wire: { status: number; response: unknown }, flag: boolean) => {
    const body = structuredClone(wire.response) as { data: Record<string, unknown> };
    body.data.mustChangePassword = flag;
    return new Response(JSON.stringify(body), { status: wire.status });
  };
  const student = authProvider.cases.find((c) => c.name === "Student-email")!;
  const required = { detail: { kind: "forbidden", code: "PASSWORD_CHANGE_REQUIRED" } };

  it("accepts an ordinary account whose flag is false", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(withFlag(student.login, false)).mockResolvedValueOnce(withFlag(student.me, false)));
    const result = await login(student.login.body);
    await expect(currentUser(result.accessToken, result.universityId)).resolves.toMatchObject({ role: "student" });
  });
  it("refuses sign-in when login reports mustChangePassword", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(withFlag(student.login, true)));
    await expect(login(student.login.body)).rejects.toMatchObject(required);
  });
  it("refuses the identity when /auth/me reports mustChangePassword", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(withFlag(student.me, true)));
    await expect(currentUser("test-token")).rejects.toMatchObject(required);
  });
  it("surfaces the server's PASSWORD_CHANGE_REQUIRED rejection", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ success: false, message: "Change your password before continuing.", data: null, errors: ["PASSWORD_CHANGE_REQUIRED"] }, { status: 403 })));
    await expect(currentUser("test-token")).rejects.toMatchObject(required);
  });
  it("rejects a response that omits the flag", async () => {
    const body = structuredClone(student.login.response) as { data: Record<string, unknown> };
    delete body.data.mustChangePassword;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(body)));
    await expect(login(student.login.body)).rejects.toMatchObject({ detail: { kind: "parse" } });
  });
});
