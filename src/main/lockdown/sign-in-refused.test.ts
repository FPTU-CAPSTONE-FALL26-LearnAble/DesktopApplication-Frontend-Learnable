// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import type { IpcMainInvokeEvent } from "electron";
import { capabilities, type Observation } from "@shared/contracts/preflight";
import { LOCKDOWN_IPC, type LockdownResult } from "@shared/contracts/lockdown";
import type { SignInPair } from "@shared/contracts/auth";
import { AdmissionRefused, type AdmittedAttempt, type AttemptIdentity } from "./admission-source";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h), on: () => {} } }));
import { createBridge } from "./test-bridge";
import { createSignInSession } from "../session/sign-in-session";
afterEach(() => { vi.useRealTimers(); handlers.clear(); });

const identity = { scheduleId: "11111111-1111-4111-8111-111111111111", enrollmentId: "22222222-2222-4222-8222-222222222222", candidateId: "33333333-3333-4333-8333-333333333333" };
const attemptId = "44444444-4444-4444-8444-444444444444";
const read = (overrides: Partial<AttemptIdentity> = {}): AttemptIdentity => ({ ...identity, attemptId, deadline: 1_801_000, serverTime: 1000, status: "Active", ...overrides });
const ready: Observation = { status: "pass", detail: "ok" };
const pair = (accessToken: string): SignInPair => ({ accessToken, refreshToken: `refresh-for-${accessToken}`, accessTokenExpiresAt: "2031-03-09T08:15:00Z" });

/** An admitted schedule whose exam service knows three accounts: the admitted candidate, another student, and one that must change its password. */
async function admitted(options: { signIn?: (pair: SignInPair) => Promise<void> } = {}) {
  vi.useFakeTimers();
  let now = 1000;
  const reads = vi.fn();
  /** While false, main's attempt reads fail as they do under a refused sign-in: no answer from the exam service. */
  const service = { answering: true };
  const accounts: Record<string, { candidateId: string; mustChangePassword: boolean }> = {
    "candidate-token": { candidateId: identity.candidateId, mustChangePassword: false },
    "other-token": { candidateId: "55555555-5555-4555-8555-555555555555", mustChangePassword: false },
    "reset-token": { candidateId: identity.candidateId, mustChangePassword: true },
  };
  const admission = {
    admit: async (): Promise<AdmittedAttempt> => ({ ...read(), candidateId: identity.candidateId } as AdmittedAttempt),
    attempt: async () => { reads(); if (!service.answering) throw new AdmissionRefused("unavailable"); return read({ serverTime: now }); },
    receipt: async () => { throw new AdmissionRefused("unavailable"); },
    identify: async (token: string) => { const who = accounts[token]; if (!who) throw new AdmissionRefused("unauthorized"); return who; },
  };
  const accepted = vi.fn(options.signIn ?? (async (_pair: SignInPair) => {}));
  const b = await createBridge(handlers, { schedule: { identity, admission }, signIn: accepted, observe: async () => Object.fromEntries(capabilities.map(id => [id, ready])) });
  await b.enter();
  const s = await b.state();
  const advance = async (ms: number) => { now += ms; b.setNow(now); await vi.advanceTimersByTimeAsync(ms); };
  const signInAgain = (accessToken: string) => b.invoke(LOCKDOWN_IPC.signIn, { requestId: randomUUID(), lockdownId: s.lockdownId, pair: pair(accessToken) }) as Promise<LockdownResult>;
  return { ...b, s, advance, reads, accepted, signInAgain, service };
}

it("a refused renewal during an attempt pauses answering for a re-sign-in, keeping restrictions, the attempt and the deadline", async () => {
  const b = await admitted();
  expect(b.lockdown.holdRefusedSignIn()).toBe(true);
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false, suspensions: ["sign-in-refused"], admission: { attemptId, deadline: 1_801_000 } });
  expect(b.restricted()).toBe(true);
  // Held again by the next request: the same single reason, and the service answering does not clear it.
  expect(b.lockdown.holdRefusedSignIn()).toBe(true);
  await b.advance(30_000);
  expect(await b.state()).toMatchObject({ phase: "Suspended", connectivity: "connected", suspensions: ["sign-in-refused"] });
  expect(b.restricted()).toBe(true);
});

it("no attempt holds a refused renewal outside an admitted lockdown", async () => {
  const b = await admitted();
  b.lockdown.emergencyExit(b.s.lockdownId!);
  expect(b.lockdown.holdRefusedSignIn()).toBe(false);
  expect(await b.state()).toMatchObject({ phase: "Released" });
});

it("signing in again as the admitted candidate keeps the new sign-in, resumes answering and re-reads the same attempt", async () => {
  const b = await admitted();
  b.lockdown.holdRefusedSignIn();
  b.reads.mockClear();
  const result = await b.signInAgain("candidate-token");
  expect(result).toMatchObject({ ok: true, state: { phase: "Active", canAnswer: true, suspensions: [], admission: { attemptId, deadline: 1_801_000 } } });
  expect(b.accepted).toHaveBeenCalledWith(pair("candidate-token"));
  await vi.advanceTimersByTimeAsync(0);
  expect(b.reads).toHaveBeenCalled();
  expect(await b.state()).toMatchObject({ phase: "Active", admission: { attemptId, deadline: 1_801_000 } });
});

it("rejects a sign-in as any other account: the prompt stays and the session is not replaced", async () => {
  const b = await admitted();
  b.lockdown.holdRefusedSignIn();
  expect(await b.signInAgain("other-token")).toMatchObject({ ok: false, detail: "other-account" });
  expect(await b.signInAgain("unknown-token")).toMatchObject({ ok: false, detail: "not-accepted" });
  expect(b.accepted).not.toHaveBeenCalled();
  expect(await b.state()).toMatchObject({ phase: "Suspended", suspensions: ["sign-in-refused"] });
  // The admitted candidate can still sign in afterwards.
  expect(await b.signInAgain("candidate-token")).toMatchObject({ ok: true, state: { phase: "Active" } });
});

it("does not admit an account that now has to change its password", async () => {
  const b = await admitted();
  b.lockdown.holdRefusedSignIn();
  expect(await b.signInAgain("reset-token")).toMatchObject({ ok: false, detail: "password-change-required" });
  expect(b.accepted).not.toHaveBeenCalled();
  expect(await b.state()).toMatchObject({ phase: "Suspended", suspensions: ["sign-in-refused"] });
});

it("keeps other suspension reasons when the sign-in is restored", async () => {
  const b = await admitted();
  b.lockdown.observe("required-input-control-failed", true);
  b.lockdown.holdRefusedSignIn();
  expect(await b.state()).toMatchObject({ suspensions: ["required-input-control-failed", "sign-in-refused"] });
  expect(await b.signInAgain("candidate-token")).toMatchObject({ ok: true, state: { phase: "Suspended", canAnswer: false, suspensions: ["required-input-control-failed"] } });
});

it("offers no re-sign-in unless the sign-in was refused during this attempt", async () => {
  const b = await admitted();
  expect(await b.signInAgain("candidate-token")).toMatchObject({ ok: false, detail: "invalid-state" });
  expect(b.accepted).not.toHaveBeenCalled();
});

it("does not report the exam service unreachable while only the sign-in is refused, and resumes with contact after re-sign-in", async () => {
  const b = await admitted();
  b.service.answering = false;
  b.lockdown.holdRefusedSignIn();
  await b.advance(95_000);
  expect(await b.state()).toMatchObject({ phase: "Suspended", suspensions: ["sign-in-refused"] });
  b.service.answering = true;
  expect(await b.signInAgain("candidate-token")).toMatchObject({ ok: true, state: { phase: "Active" } });
  await b.advance(10_000);
  expect(await b.state()).toMatchObject({ phase: "Active", connectivity: "connected", suspensions: [] });
});

/** Recorded wire cases from the backend provider test (`npm run test:contract:session`). */
declare const __SESSION_PROVIDER_CASES__: { cases: { name: string; status: number; response: string }[] };
const refusal = __SESSION_PROVIDER_CASES__.cases.find(c => c.name === "renewal-refused")!;

it("replays the recorded refusal through main's real sign-in session into the lockdown, and the same candidate recovers", async () => {
  const fetch = vi.fn(async () => new Response(refusal.response, { status: refusal.status }));
  let vault: string | null = null;
  const lockdown: { hold: () => boolean } = { hold: () => false };
  const session = createSignInSession({ baseUrl: "https://api.example.edu/api/v1", fetch: fetch as unknown as typeof globalThis.fetch,
    vault: { read: async () => vault, write: async v => { vault = v; }, clear: async () => { vault = null; } }, holdRefused: () => lockdown.hold() });
  const b = await admitted({ signIn: pair => session.signIn(pair) });
  lockdown.hold = () => b.lockdown.holdRefusedSignIn();
  await session.signIn(pair("access-1"));
  expect(await session.refused("access-1")).toEqual({ kind: "held" });
  expect(await b.state()).toMatchObject({ phase: "Suspended", suspensions: ["sign-in-refused"] });
  expect(vault).not.toBeNull();
  // The dead refresh token was presented once; a re-sign-in logs nothing out with it.
  expect(await b.signInAgain("candidate-token")).toMatchObject({ ok: true, state: { phase: "Active" } });
  expect(fetch).toHaveBeenCalledOnce();
  expect(await session.token()).toBe("candidate-token");
});

it("ends a held sign-in on the next request once the lockdown is released, so the exam window hears it was refused", async () => {
  const fetch = vi.fn(async () => new Response(refusal.response, { status: refusal.status }));
  let vault: string | null = null;
  const b = await admitted();
  const session = createSignInSession({ baseUrl: "https://api.example.edu/api/v1", fetch: fetch as unknown as typeof globalThis.fetch,
    vault: { read: async () => vault, write: async v => { vault = v; }, clear: async () => { vault = null; } }, holdRefused: () => b.lockdown.holdRefusedSignIn() });
  await session.signIn(pair("access-1"));
  expect(await session.refused("access-1")).toEqual({ kind: "held" });
  b.lockdown.emergencyExit(b.s.lockdownId!);
  // The refused token is still handed out once, so the request it goes with comes back refused and ends the sign-in.
  expect(await session.token()).toBe("access-1");
  expect(await session.refused("access-1")).toEqual({ kind: "refused" });
  expect(vault).toBeNull();
});
