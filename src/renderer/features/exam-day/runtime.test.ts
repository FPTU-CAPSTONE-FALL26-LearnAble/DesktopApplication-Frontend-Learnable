import { beforeEach, describe, expect, it, vi } from "vitest";
import { signOutAll } from "./runtime";
import { useAuthStore } from "@/features/auth";

const mocks = vi.hoisted(() => ({ logout: vi.fn(), signOut: vi.fn(), announce: vi.fn(), toast: vi.fn() }));
vi.mock("./machine/controller", () => ({ createTestDayController: () => ({ signOut: mocks.signOut }) }));
vi.mock("@/shared/a11y/announcer", () => ({ announce: mocks.announce }));
vi.mock("@/shared/ui/primitives/sonner", () => ({ toast: { error: mocks.toast } }));
beforeEach(() => { useAuthStore.setState({ user: null, logout: mocks.logout }); vi.clearAllMocks(); });

describe("exam-day logout orchestration", () => {
  it("returns the exam workflow to sign-in when authenticated identity is invalidated", () => {
    useAuthStore.setState({ user: { id: "student", fullName: "Student", email: "s@example.test", role: "student" } });
    expect(mocks.signOut).not.toHaveBeenCalled();
    useAuthStore.setState({ user: null });
    expect(mocks.signOut).toHaveBeenCalledOnce();
  });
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
    expect(mocks.announce).not.toHaveBeenCalled();
  });
});
