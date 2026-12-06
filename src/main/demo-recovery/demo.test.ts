// @vitest-environment node
import { expect, it, vi } from "vitest";
import { createDemoRecovery } from "./coordinator";
import { PRODUCTION_LEASE_MAX_MS } from "./lease";

it("starts once with a fixed deadline and exits without producing a receipt", async () => {
  let now = 1000;
  const demo = createDemoRecovery({
    now: () => now,
    registerEscape: () => true,
    unregisterEscape: vi.fn(),
    launch: async () => ({ release: vi.fn() }),
  });
  const started = await demo.start();
  expect(started).toMatchObject({ phase: "active", deadline: 1000 + PRODUCTION_LEASE_MAX_MS, restrictionFree: true });
  now = 9000;
  expect(await demo.start()).toEqual(started);
  expect(demo.exit(started.sessionId)).toMatchObject({ phase: "released", reason: "emergency-exit" });
  expect(demo.exit(started.sessionId)).toEqual(demo.state());
  expect(demo.state()).not.toHaveProperty("receipt");
});

it("refuses activation when the emergency shortcut is unavailable", async () => {
  const demo = createDemoRecovery({ now: () => 0, registerEscape: () => false, unregisterEscape: vi.fn(), launch: async () => { throw new Error("Must not launch"); } });
  expect(await demo.start()).toMatchObject({ phase: "released", reason: "arming-failed" });
});

it("releases on watchdog loss and cannot rearm or renew the lease", async () => {
  let failed = () => {};
  const demo = createDemoRecovery({ now: () => 0, registerEscape: () => true, unregisterEscape: vi.fn(), launch: async onFailure => { failed = onFailure; return { release: vi.fn() }; } });
  await demo.start();
  failed();
  expect(demo.state()).toMatchObject({ phase: "released", reason: "watchdog-failed" });
  expect(await demo.start()).toEqual(demo.state());
  expect(demo.observations().map(event => event.type)).toEqual(["arming", "active", "released"]);
});

it("emergency exit during arming cannot be undone by a late watchdog", async () => {
  let ready!: (watchdog: { release(): void }) => void;
  const demo = createDemoRecovery({ now: () => 0, registerEscape: () => true, unregisterEscape: vi.fn(), launch: () => new Promise(resolve => { ready = resolve; }) });
  const pending = demo.start();
  demo.exit(demo.state().sessionId);
  ready({ release: vi.fn() });
  expect(await pending).toMatchObject({ phase: "released", reason: "emergency-exit" });
});

it("fixed expiry releases independently of any save, credentials or submission", async () => {
  let expire = () => {};
  const demo = createDemoRecovery({ now: () => 5000, registerEscape: () => true, unregisterEscape: vi.fn(), launch: async (_failed, expired) => { expire = expired; return { release: vi.fn() }; } });
  await demo.start();
  expire();
  expect(demo.state()).toMatchObject({ phase: "released", deadline: 5000 + PRODUCTION_LEASE_MAX_MS, reason: "lease-limit" });
  expect(demo.observations().at(-1)).toMatchObject({ type: "released", reason: "lease-limit", source: "main" });
});

it("holds a shorter lease for its own bounded length and passes it to the watchdog", async () => {
  let expire = () => {}, seen = 0;
  const demo = createDemoRecovery({ now: () => 1000, leaseMs: 7_200_000, registerEscape: () => true, unregisterEscape: vi.fn(), launch: async (_failed, expired, deadline) => { expire = expired; seen = deadline; return { release: vi.fn() }; } });
  expect(await demo.start()).toMatchObject({ phase: "active", deadline: 7_201_000 });
  expect(seen).toBe(7_201_000);
  expire();
  expect(demo.state()).toMatchObject({ phase: "released", reason: "lease-limit" });
  expect(demo.state()).not.toHaveProperty("receipt");
});

it("refuses a lease above the ceiling or below the watchdog floor", async () => {
  const launch = vi.fn();
  for (const leaseMs of [21_600_001, 299_999]) {
    const demo = createDemoRecovery({ now: () => 0, leaseMs, registerEscape: () => true, unregisterEscape: vi.fn(), launch });
    expect(await demo.start()).toMatchObject({ phase: "released", reason: "arming-failed" });
  }
  expect(launch).not.toHaveBeenCalled();
});

it("arms the lease length the entry asks for and keeps it for later starts", async () => {
  let seenLease = 0;
  const demo = createDemoRecovery({ now: () => 0, registerEscape: () => true, unregisterEscape: vi.fn(), launch: async (_f, _e, _d, leaseMs) => { seenLease = leaseMs; return { release: vi.fn() }; } });
  expect(await demo.start(3_600_000)).toMatchObject({ phase: "active", deadline: 3_600_000, leaseMs: 3_600_000 });
  expect(seenLease).toBe(3_600_000);
  expect(await demo.start(600_000)).toMatchObject({ leaseMs: 3_600_000 });
});

it("reopens only after a lease closed by a verified submission, and arms a fresh lease", async () => {
  const release = vi.fn();
  const demo = createDemoRecovery({ now: () => 0, registerEscape: () => true, unregisterEscape: vi.fn(), launch: async () => ({ release }) });
  const first = await demo.start(3_600_000);
  expect(demo.reopen()).toBe(false);
  demo.closeLease();
  expect(demo.reopen()).toBe(true);
  expect(demo.state()).toMatchObject({ phase: "idle", reason: null, sessionId: null, deadline: null, leaseMs: PRODUCTION_LEASE_MAX_MS });
  const second = await demo.start(1_800_000);
  expect(second).toMatchObject({ phase: "active", leaseMs: 1_800_000 });
  expect(second.sessionId).not.toBe(first.sessionId);
  expect(second.sequence).toBeGreaterThan(first.sequence);
});

it.each(["emergency-exit", "watchdog-failed", "lease-limit"] as const)("keeps the restart rule after %s", async reason => {
  let failed = () => {}, expired = () => {};
  const demo = createDemoRecovery({ now: () => 0, registerEscape: () => true, unregisterEscape: vi.fn(), launch: async (f, e) => { failed = f; expired = e; return { release: vi.fn() }; } });
  const started = await demo.start();
  if (reason === "emergency-exit") demo.exit(started.sessionId);
  else if (reason === "watchdog-failed") failed();
  else expired();
  expect(demo.state()).toMatchObject({ phase: "released", reason });
  expect(demo.reopen()).toBe(false);
  expect(await demo.start()).toMatchObject({ phase: "released", reason });
});
