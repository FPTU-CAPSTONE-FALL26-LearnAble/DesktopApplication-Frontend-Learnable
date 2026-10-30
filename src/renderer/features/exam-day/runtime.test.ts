import { beforeEach, describe, expect, it, vi } from "vitest";
import { signOutAll } from "./runtime";

const mocks = vi.hoisted(() => ({ logout: vi.fn(), signOut: vi.fn(), announce: vi.fn(), toast: vi.fn() }));
vi.mock("@/features/auth", () => ({ useAuthStore: { getState: () => ({ logout: mocks.logout }) } }));
vi.mock("./machine/controller", () => ({ createTestDayController: () => ({ signOut: mocks.signOut }) }));
vi.mock("@/shared/a11y/announcer", () => ({ announce: mocks.announce }));
vi.mock("@/shared/ui/primitives/sonner", () => ({ toast: { error: mocks.toast } }));
beforeEach(() => vi.clearAllMocks());

describe("exam-day logout orchestration", () => {
  it("does not reset the exam workflow before secure logout completes", async () => {
    let finish!: () => void;
    mocks.logout.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    const pending = signOutAll();
    expect(mocks.signOut).not.toHaveBeenCalled();
    finish(); await pending;
    expect(mocks.signOut).toHaveBeenCalledOnce();
  });
  it("keeps the workflow and reports a visible, announced error on failure", async () => {
    mocks.logout.mockRejectedValueOnce(new Error("clear failed"));
    await signOutAll();
    expect(mocks.signOut).not.toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenCalledWith(expect.stringContaining("Please try signing out again"));
    expect(mocks.announce).toHaveBeenCalledWith(expect.any(String), { assertive: true });
  });
});
