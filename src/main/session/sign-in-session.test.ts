// @vitest-environment node
import { expect, it, vi } from "vitest";
import { createSignInSession } from "./sign-in-session";
import type { TokenVault } from "../secure-storage/tokenVault";

/** Renewal and logout wire cases exported by the existing backend test host (`npm run test:contract:session`). */
declare const __SESSION_PROVIDER_CASES__: { cases: { name: string; path: string; method: string; status: number; response: string }[] };
const wire = (name: string) => __SESSION_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const base = "https://api.example.edu/api/v1";
const MINUTE = 60_000;

/** The provider's renewal response, carrying the pair this fake exam service issued. */
function issued(accessToken: string, refreshToken: string, expiresAt: number): Response {
  const body = JSON.parse(wire("renewal").response);
  // Only the values change; which fields exist is the provider's, so a dropped field reaches the session as dropped.
  const values: Record<string, string> = { accessToken, refreshToken, accessTokenExpiresAt: new Date(expiresAt).toISOString() };
  for (const key of Object.keys(values)) if (key in body.data) body.data[key] = values[key];
  return new Response(JSON.stringify(body), { status: wire("renewal").status });
}
const renewed = (accessToken: string) => ({ kind: "renewed", accessToken });
const recorded = (name: string) => new Response(wire(name).response || null, { status: wire(name).status });

/**
 * A fake exam service that rotates refresh tokens as the real one does: each renewal revokes the token it used.
 * Lifetimes are chosen per test; the session must take them from the response, never assume them.
 */
function examService(options: { lifetimeMs?: number; refresh?: () => Response | Promise<Response>; logout?: () => Response | Promise<Response> } = {}) {
  let clock = Date.parse("2031-03-09T08:00:00Z"), issuedCount = 0;
  const valid = new Set<string>();
  const requests: { path: string; body: unknown }[] = [];
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    const path = url.slice(base.length), body = init.body ? JSON.parse(init.body as string) : undefined;
    requests.push({ path, body });
    if (path === "/auth/refresh-token") {
      if (options.refresh) return options.refresh();
      if (!valid.delete(body.refreshToken)) return recorded("renewal-refused");
      return pair();
    }
    if (path === "/auth/logout") {
      if (options.logout) return options.logout();
      return valid.delete(body.refreshToken) ? recorded("logout") : recorded("logout-unknown");
    }
    throw new Error(`unexpected ${path}`);
  });
  function pair() {
    issuedCount++;
    const refreshToken = `refresh-${issuedCount}`;
    valid.add(refreshToken);
    return issued(`access-${issuedCount}`, refreshToken, clock + (options.lifetimeMs ?? 15 * MINUTE));
  }
  /** What the sign-in screen hands main after a successful login. */
  async function login() {
    const data = ((await pair().json()) as { data: { accessToken: string; refreshToken: string; accessTokenExpiresAt: string } }).data;
    return { accessToken: data.accessToken, refreshToken: data.refreshToken, accessTokenExpiresAt: data.accessTokenExpiresAt };
  }
  return {
    fetch, requests, login, valid,
    advance(ms: number) { clock += ms; },
    now: () => clock,
    renewals: () => requests.filter(r => r.path === "/auth/refresh-token").length,
  };
}

function memoryVault(initial: string | null = null): TokenVault & { content: () => string | null } {
  let content = initial;
  return {
    content: () => content,
    read: async () => content,
    write: async value => { content = value; },
    clear: async () => { content = null; },
  };
}

function session(service: ReturnType<typeof examService>, vault = memoryVault()) {
  return createSignInSession({ baseUrl: base, vault, now: service.now, fetch: service.fetch as unknown as typeof globalThis.fetch });
}

it("hands out the issued access token without contacting the exam service while plenty of validity remains", async () => {
  const service = examService();
  const s = session(service);
  await s.signIn(await service.login());
  service.advance(10 * MINUTE);
  expect(await s.token()).toBe("access-1");
  expect(service.renewals()).toBe(0);
});

it("renews once about two minutes of validity remain and keeps the renewed pair across a restart", async () => {
  const service = examService();
  const vault = memoryVault();
  const s = session(service, vault);
  await s.signIn(await service.login());
  service.advance(13 * MINUTE + 30_000);
  expect(await s.token()).toBe("access-2");
  expect(service.requests).toEqual([{ path: "/auth/refresh-token", body: { refreshToken: "refresh-1" } }]);
  // A fresh main process reading the same vault continues with the renewed pair, not the revoked one.
  expect(await session(service, vault).token()).toBe("access-2");
  expect(service.renewals()).toBe(1);
});

it("takes the renewal moment from the expiry the exam service returned, never an assumed lifetime", async () => {
  const service = examService({ lifetimeMs: 60 * MINUTE });
  const s = session(service);
  await s.signIn(await service.login());
  service.advance(30 * MINUTE);
  expect(await s.token()).toBe("access-1");
  service.advance(28 * MINUTE + 30_000);
  expect(await s.token()).toBe("access-2");
});

it("renews once when the exam service refuses the access token and hands back the token to retry with", async () => {
  const service = examService();
  const s = session(service);
  await s.signIn(await service.login());
  // The local clock says the token is fresh, but the exam service has zero clock tolerance and refuses it.
  expect(await s.refused("access-1")).toEqual(renewed("access-2"));
  expect(await s.token()).toBe("access-2");
  expect(service.renewals()).toBe(1);
});

it("shares one in-flight renewal between concurrent callers, so a rotated refresh token is never presented twice", async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const service = examService();
  const original = service.fetch.getMockImplementation()!;
  service.fetch.mockImplementation(async (url, init) => { await gate; return original(url, init); });
  const s = session(service);
  await s.signIn(await service.login());
  service.advance(14 * MINUTE);
  const callers = [s.token(), s.refused("access-1"), s.token(), s.refused("access-1")];
  release();
  expect(await Promise.all(callers)).toEqual(["access-2", renewed("access-2"), "access-2", renewed("access-2")]);
  expect(service.requests.filter(r => r.path === "/auth/refresh-token")).toEqual([{ path: "/auth/refresh-token", body: { refreshToken: "refresh-1" } }]);
});

it("does not renew again for a refusal of a token it has already replaced", async () => {
  const service = examService();
  const s = session(service);
  await s.signIn(await service.login());
  expect(await s.refused("access-1")).toEqual(renewed("access-2"));
  // A request that left with the old token comes back refused after the renewal finished.
  expect(await s.refused("access-1")).toEqual(renewed("access-2"));
  expect(service.renewals()).toBe(1);
});

it("ends the session on this computer when the exam service refuses renewal", async () => {
  const service = examService({ refresh: () => recorded("renewal-refused") });
  const vault = memoryVault();
  const s = session(service, vault);
  await s.signIn(await service.login());
  expect(await s.refused("access-1")).toEqual({ kind: "refused" });
  expect(await s.token()).toBeNull();
  expect(vault.content()).toBeNull();
});

it("keeps the session when renewal cannot reach the exam service", async () => {
  const service = examService({ refresh: () => { throw new TypeError("network down"); } });
  const vault = memoryVault();
  const s = session(service, vault);
  await s.signIn(await service.login());
  service.advance(14 * MINUTE);
  // The held token is still offered: the exam service's clock may yet accept it.
  expect(await s.token()).toBe("access-1");
  expect(await s.refused("access-1")).toEqual({ kind: "unreachable" });
  expect(vault.content()).not.toBeNull();
});

it("retries renewal on the next request after an outage and never clears the session meanwhile", async () => {
  let reachable = false;
  const service = examService();
  const original = service.fetch.getMockImplementation()!;
  service.fetch.mockImplementation(async (url, init) => {
    if (!reachable && String(url).endsWith("/refresh-token")) throw new TypeError("network down");
    return original(url, init);
  });
  const vault = memoryVault();
  const s = session(service, vault);
  await s.signIn(await service.login());
  // The outage spans the expiry of the access token.
  service.advance(16 * MINUTE);
  expect(await s.refused("access-1")).toEqual({ kind: "unreachable" });
  expect(await s.refused("access-1")).toEqual({ kind: "unreachable" });
  expect(vault.content()).not.toBeNull();
  reachable = true;
  expect(await s.refused("access-1")).toEqual(renewed("access-2"));
  expect(await s.token()).toBe("access-2");
});

it("treats a renewal answered with a server fault as unreachable, never as a refusal", async () => {
  const service = examService({ refresh: () => new Response(null, { status: 503 }) });
  const vault = memoryVault();
  const s = session(service, vault);
  await s.signIn(await service.login());
  expect(await s.refused("access-1")).toEqual({ kind: "unreachable" });
  expect(vault.content()).not.toBeNull();
});

/** A bare access token as today's vault stores it, with the given `exp` claim. */
const legacyToken = (expiresAt: number) => `header.${Buffer.from(JSON.stringify({ exp: Math.floor(expiresAt / 1000) })).toString("base64url")}.signature`;

it("treats today's single stored access token as a session without renewal: usable until it expires, then signed out", async () => {
  const service = examService();
  const token = legacyToken(service.now() + 5 * MINUTE);
  const vault = memoryVault(token);
  const s = session(service, vault);
  expect(await s.token()).toBe(token);
  service.advance(5 * MINUTE);
  expect(await s.token()).toBeNull();
  expect(vault.content()).toBeNull();
  expect(service.renewals()).toBe(0);
});

it("signs out of today's single stored access token when it is refused", async () => {
  const service = examService();
  const token = legacyToken(service.now() + 5 * MINUTE);
  const vault = memoryVault(token);
  expect(await session(service, vault).refused(token)).toEqual({ kind: "refused" });
  expect(vault.content()).toBeNull();
  expect(service.renewals()).toBe(0);
});

it("signs out on the exam service with the refresh token, so the session cannot be renewed again", async () => {
  const service = examService();
  const vault = memoryVault();
  const s = session(service, vault);
  await s.signIn(await service.login());
  await s.signOut();
  expect(service.requests).toEqual([{ path: "/auth/logout", body: { refreshToken: "refresh-1" } }]);
  expect(service.valid.has("refresh-1")).toBe(false);
  expect(vault.content()).toBeNull();
});

it.each([
  ["unreachable", () => { throw new TypeError("network down"); }],
  ["answering not found", () => recorded("logout-unknown")],
])("completes sign-out on this computer when the exam service is %s", async (_name, logout) => {
  const service = examService({ logout });
  const vault = memoryVault();
  const s = session(service, vault);
  await s.signIn(await service.login());
  await s.signOut();
  expect(vault.content()).toBeNull();
  expect(await s.token()).toBeNull();
});

it("never lets a renewal that outlives its session write over the next sign-in", async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const service = examService();
  const original = service.fetch.getMockImplementation()!;
  service.fetch.mockImplementation(async (url, init) => { if (String(url).endsWith("/refresh-token")) await gate; return original(url, init); });
  const s = session(service);
  await s.signIn(await service.login());
  const renewal = s.refused("access-1");
  const next = await service.login();
  const signIn = s.signIn(next);
  release();
  await Promise.all([renewal, signIn]);
  expect(await s.token()).toBe(next.accessToken);
});

/** Holds every renewal at the exam service until `release` is called. */
function heldRenewals(service: ReturnType<typeof examService>) {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const original = service.fetch.getMockImplementation()!;
  service.fetch.mockImplementation(async (url, init) => { if (String(url).endsWith("/refresh-token")) await gate; return original(url, init); });
  return () => release();
}

it("signs out the pair a renewal issued while sign-out was waiting, so no refresh token stays valid", async () => {
  const service = examService();
  const vault = memoryVault();
  const s = session(service, vault);
  await s.signIn(await service.login());
  const release = heldRenewals(service);
  const renewal = s.refused("access-1");
  const signOut = s.signOut();
  release();
  await Promise.all([renewal, signOut]);
  expect(service.valid.size).toBe(0);
  expect(vault.content()).toBeNull();
  expect(await s.token()).toBeNull();
});

it("never retries a late refusal with the token of the next sign-in", async () => {
  const service = examService();
  const s = session(service);
  await s.signIn(await service.login());
  await s.signOut();
  const next = await service.login();
  await s.signIn(next);
  // A request that left under the first sign-in comes back refused: it must not be resent as the next student.
  expect(await s.refused("access-1")).toEqual({ kind: "refused" });
  expect(await s.token()).toBe(next.accessToken);
  expect(service.renewals()).toBe(0);
});

it("still retries a refusal of an earlier token from the same session after a restart", async () => {
  const service = examService();
  const vault = memoryVault();
  const first = session(service, vault);
  await first.signIn(await service.login());
  expect(await first.refused("access-1")).toEqual(renewed("access-2"));
  // A restarted main only knows the stored pair; a refusal of the stored token itself still renews.
  const restarted = session(service, vault);
  expect(await restarted.refused("access-2")).toEqual(renewed("access-3"));
});

it("logs out the pair a renewal brought back after a newer sign-in replaced the session", async () => {
  const service = examService();
  const s = session(service);
  await s.signIn(await service.login());
  const release = heldRenewals(service);
  const renewal = s.refused("access-1");
  const next = await service.login();
  const signIn = s.signIn(next);
  release();
  await Promise.all([renewal, signIn]);
  await vi.waitFor(() => expect([...service.valid]).toEqual([next.refreshToken]));
});

it("treats a renewal answered with a validation error as unreachable, not as a refusal", async () => {
  const service = examService({ refresh: () => new Response(null, { status: 400 }) });
  const vault = memoryVault();
  const s = session(service, vault);
  await s.signIn(await service.login());
  expect(await s.refused("access-1")).toEqual({ kind: "unreachable" });
  expect(vault.content()).not.toBeNull();
});

it("signs out of stored content that is neither a session nor a readable access token", async () => {
  const service = examService();
  const vault = memoryVault("not-a-token");
  expect(await session(service, vault).token()).toBeNull();
  expect(vault.content()).toBeNull();
});

/** A session whose refusals an attempt in progress may hold, as main's lockdown does while a student is admitted. */
function heldSession(service: ReturnType<typeof examService>, vault = memoryVault()) {
  const attempt = { inProgress: true };
  const holdRefused = vi.fn(() => attempt.inProgress);
  const s = createSignInSession({ baseUrl: base, vault, now: service.now, fetch: service.fetch as unknown as typeof globalThis.fetch, holdRefused });
  return { s, attempt, holdRefused, vault };
}

it("holds a refused renewal during an attempt: nothing is cleared and the dead refresh token is never presented again", async () => {
  const service = examService({ refresh: () => recorded("renewal-refused") });
  const { s, holdRefused, vault } = heldSession(service);
  await s.signIn(await service.login());
  const stored = vault.content();
  expect(await s.refused("access-1")).toEqual({ kind: "held" });
  expect(holdRefused).toHaveBeenCalled();
  expect(vault.content()).toBe(stored);
  // Later requests are told the same without asking the exam service again.
  service.advance(20 * MINUTE);
  expect(await s.token()).toBe("access-1");
  expect(await s.refused("access-1")).toEqual({ kind: "held" });
  expect(service.renewals()).toBe(1);
});

it("holds a refusal met by proactive renewal during an attempt", async () => {
  const service = examService({ refresh: () => recorded("renewal-refused") });
  const { s, holdRefused, vault } = heldSession(service);
  await s.signIn(await service.login());
  service.advance(14 * MINUTE);
  expect(await s.token()).toBe("access-1");
  expect(holdRefused).toHaveBeenCalled();
  expect(vault.content()).not.toBeNull();
  expect(await s.refused("access-1")).toEqual({ kind: "held" });
  expect(service.renewals()).toBe(1);
});

it("a fresh sign-in replaces a held session and renewal works again", async () => {
  let refuse = true;
  const service = examService();
  const original = service.fetch.getMockImplementation()!;
  service.fetch.mockImplementation(async (url, init) => refuse && String(url).endsWith("/refresh-token") ? recorded("renewal-refused") : original(url, init));
  const { s } = heldSession(service);
  await s.signIn(await service.login());
  expect(await s.refused("access-1")).toEqual({ kind: "held" });
  refuse = false;
  await s.signIn(await service.login());
  expect(await s.token()).toBe("access-2");
  expect(await s.refused("access-2")).toEqual(renewed("access-3"));
});

it("ends a held session once no attempt holds it any more", async () => {
  const service = examService({ refresh: () => recorded("renewal-refused") });
  const { s, attempt, vault } = heldSession(service);
  await s.signIn(await service.login());
  expect(await s.refused("access-1")).toEqual({ kind: "held" });
  attempt.inProgress = false;
  expect(await s.refused("access-1")).toEqual({ kind: "refused" });
  expect(vault.content()).toBeNull();
  expect(await s.token()).toBeNull();
});

it("ends the session on a refused renewal when no attempt is in progress", async () => {
  const service = examService({ refresh: () => recorded("renewal-refused") });
  const { s, attempt, vault } = heldSession(service);
  attempt.inProgress = false;
  await s.signIn(await service.login());
  expect(await s.refused("access-1")).toEqual({ kind: "refused" });
  expect(vault.content()).toBeNull();
});
