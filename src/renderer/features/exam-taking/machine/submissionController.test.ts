import { afterEach, describe, expect, it, vi } from "vitest";
import { SubmissionController, type AttemptStatus } from "./submissionController";
import { emptyAttempt, createAttemptStorage, type AttemptRecord } from "../persistence/attemptStorage";

const receipt = { submittedAt: "2026-10-31T03:00:00.000Z" };
function deferred() { let resolve!: () => void; const promise = new Promise<void>((done) => { resolve = done; }); return { promise, resolve }; }
const controllers: SubmissionController[] = [];
function setup(initial = emptyAttempt(), overrides: Partial<ConstructorParameters<typeof SubmissionController>[0]> = {}) {
  let stored = structuredClone(initial);
  const ports = {
    storage: { read: () => structuredClone(stored), write: vi.fn((record: AttemptRecord) => { stored = structuredClone(record); }) },
    saveAll: vi.fn(async () => {}), getStatus: vi.fn(async (): Promise<AttemptStatus> => ({ status: "in_progress" })),
    submit: vi.fn(async (_intentId: string) => receipt), onChange: vi.fn(), onSubmitted: vi.fn(), ...overrides,
  };
  const controller = new SubmissionController(ports); controllers.push(controller);
  return { controller, ports, stored: () => stored };
}
afterEach(() => { controllers.splice(0).forEach((controller) => controller.dispose()); localStorage.clear(); vi.useRealTimers(); });

describe("durable submission controller", () => {
  it("locks synchronously, waits for final answers, and prevents duplicate submissions", async () => {
    const gate = deferred(), { controller, ports } = setup(undefined, { saveAll: () => gate.promise }); await controller.init();
    const first = controller.requestSubmit(); const second = controller.requestSubmit();
    expect(controller.canEdit).toBe(false); expect(first).toBe(second); expect(ports.submit).not.toHaveBeenCalled();
    gate.resolve(); await first;
    expect(ports.submit).toHaveBeenCalledTimes(1); expect(controller.snapshot.phase).toBe("submitted"); expect(ports.onSubmitted).toHaveBeenCalledWith(receipt);
  });
  it("does not POST when saving fails and retries the original intent", async () => {
    const saveAll = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    const { controller, ports, stored } = setup(undefined, { saveAll }); await controller.init(); await controller.requestSubmit(true);
    expect(controller.snapshot.phase).toBe("save-error"); expect(controller.canEdit).toBe(false); expect(ports.submit).not.toHaveBeenCalled();
    const pending = stored().submission; expect(pending.status).toBe("pending");
    await controller.retry(); expect(ports.submit).toHaveBeenCalledWith(pending.status === "pending" ? pending.intentId : "");
  });
  it("automatically retries expiry after a failed save without needing another timer expiry", async () => {
    vi.useFakeTimers(); const saveAll = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    const { controller, ports } = setup(undefined, { saveAll }); await controller.init(); await controller.requestSubmit(true);
    await vi.advanceTimersByTimeAsync(1000); expect(ports.submit).toHaveBeenCalledOnce();
  });
  it("recovers a lost submit response from authoritative status without posting again", async () => {
    const submit = vi.fn(async () => { throw new Error("lost response"); });
    const getStatus = vi.fn().mockResolvedValueOnce({ status: "in_progress" }).mockResolvedValue({ status: "submitted", ...receipt });
    const { controller, ports } = setup(undefined, { submit, getStatus }); await controller.init(); await controller.requestSubmit();
    expect(controller.snapshot.phase).toBe("submit-error"); await controller.retry();
    expect(submit).toHaveBeenCalledOnce(); expect(ports.onSubmitted).toHaveBeenCalledWith(receipt);
  });
  it("retains the same idempotency key after an authoritative active status", async () => {
    const submit = vi.fn().mockRejectedValueOnce(new Error("lost")).mockResolvedValue(receipt);
    const { controller } = setup(undefined, { submit }); await controller.init(); await controller.requestSubmit(); await controller.retry();
    expect(submit.mock.calls[0][0]).toBe(submit.mock.calls[1][0]);
  });
  it("never blindly retries an ambiguous POST when the backend omits status", async () => {
    const submit = vi.fn(async () => { throw new Error("lost"); });
    const { controller } = setup(undefined, { submit, getStatus: async () => ({ status: "unknown" }) });
    await controller.init(); await controller.requestSubmit(); await controller.retry(); await controller.retry();
    expect(submit).toHaveBeenCalledOnce(); expect(controller.snapshot.phase).toBe("reconciling"); expect(controller.canEdit).toBe(false);
  });
  it("restores pending/submitted attempts as locked after reload", async () => {
    const pending = { ...emptyAttempt(), submission: { status: "pending" as const, intentId: "stable", expired: true, postStarted: true } };
    const { controller, ports } = setup(pending, { getStatus: async () => ({ status: "submitted", ...receipt }) }); await controller.init();
    expect(ports.submit).not.toHaveBeenCalled(); expect(controller.canEdit).toBe(false);
    const restored = setup({ ...emptyAttempt(), submission: { status: "submitted", receipt } }); await restored.controller.init();
    expect(restored.controller.snapshot.phase).toBe("submitted"); expect(restored.ports.submit).not.toHaveBeenCalled();
  });
  it("does not send a request if the durable intent marker cannot be written", async () => {
    const { controller, ports } = setup(undefined, { storage: { read: emptyAttempt, write: () => { throw new Error("quota"); } } });
    await controller.init(); await controller.requestSubmit(); expect(ports.submit).not.toHaveBeenCalled(); expect(controller.snapshot.phase).toBe("storage-error");
  });
  it("recovers a failed receipt write without resubmitting", async () => {
    let fail = true; const storage = { read: emptyAttempt, write: vi.fn((record: AttemptRecord) => {
      if (record.submission.status === "submitted" && fail) throw new Error("quota");
    }) };
    const { controller, ports } = setup(undefined, { storage }); await controller.init(); await controller.requestSubmit();
    expect(controller.snapshot.phase).toBe("storage-error"); fail = false; await controller.retry();
    expect(ports.submit).toHaveBeenCalledOnce(); expect(controller.snapshot.phase).toBe("submitted");
  });
  it("persists navigation and flags under the candidate/session key", async () => {
    const a = createAttemptStorage("student-a", "s"), b = createAttemptStorage("student-b", "s"), c = createAttemptStorage("student-a", "other");
    const { controller } = setup(undefined, { storage: a }); await controller.init();
    controller.updatePosition({ questionId: "q2", view: "review", filter: "flagged" }); controller.toggleFlag("q2");
    expect(a.read()).toMatchObject({ navigation: { questionId: "q2", view: "review", filter: "flagged" }, flags: ["q2"] });
    expect(b.read()).toEqual(emptyAttempt()); expect(c.read()).toEqual(emptyAttempt());
  });
  it("blocks malformed local metadata and can retry its recovery", async () => {
    let bad = true; const { controller } = setup(undefined, { storage: { read: () => { if (bad) throw new Error("corrupt"); return emptyAttempt(); }, write: vi.fn() } });
    await controller.init(); expect(controller.canEdit).toBe(false); bad = false; await controller.retry(); expect(controller.canEdit).toBe(true);
  });
  it("retries metadata storage errors without unexpectedly submitting an editing attempt", async () => {
    let fail = true;
    const { controller, ports } = setup(undefined, { storage: { read: emptyAttempt, write: () => { if (fail) throw new Error("quota"); } } });
    await controller.init(); controller.toggleFlag("q1"); expect(controller.canEdit).toBe(false);
    fail = false; await controller.retry(); expect(controller.canEdit).toBe(true); expect(ports.submit).not.toHaveBeenCalled();
  });
  it("keeps an attempt locked when a status response is invalid or unauthorized", async () => {
    const { controller, ports } = setup(undefined, { getStatus: async () => { throw new Error("bad status response"); } });
    await controller.init(); expect(controller.canEdit).toBe(false); await controller.requestSubmit(true);
    expect(ports.submit).not.toHaveBeenCalled(); expect(controller.snapshot.phase).toBe("reconciling");
  });
  it("ignores late server replies and scheduled retries after disposal", async () => {
    const gate = deferred(); const { controller, ports } = setup(undefined, { submit: async () => { await gate.promise; return receipt; } });
    await controller.init(); const submit = controller.requestSubmit(); controller.dispose(); const calls = vi.mocked(ports.onChange).mock.calls.length;
    gate.resolve(); await submit; expect(ports.onSubmitted).not.toHaveBeenCalled(); expect(ports.onChange).toHaveBeenCalledTimes(calls);
  });
});
