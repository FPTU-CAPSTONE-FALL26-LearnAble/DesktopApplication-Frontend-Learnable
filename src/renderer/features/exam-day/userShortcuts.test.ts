import { afterEach, expect, it, vi } from "vitest";
import { readMyShortcuts } from "@/api/userShortcuts";
import { clearUserShortcuts, loadUserShortcuts, useUserShortcutsStore } from "./userShortcuts";

vi.mock("@/api/userShortcuts", () => ({ readMyShortcuts: vi.fn() }));
const read = vi.mocked(readMyShortcuts);
afterEach(() => { clearUserShortcuts(); localStorage.clear(); vi.clearAllMocks(); });

const next = { actionCode: "NEXT_QUESTION", keyCombination: "Alt+KeyN", isEnabled: true };
const prev = { actionCode: "PREVIOUS_QUESTION", keyCombination: "Alt+KeyP", isEnabled: true };

it("reads the student's shortcuts and keeps them for the next sign-in", async () => {
  read.mockResolvedValueOnce([next]);
  await loadUserShortcuts("student-1");
  expect(useUserShortcutsStore.getState()).toEqual({ userId: "student-1", shortcuts: [next] });

  clearUserShortcuts();
  expect(useUserShortcutsStore.getState()).toEqual({ userId: null, shortcuts: [] });
  read.mockRejectedValueOnce(new Error("offline"));
  await loadUserShortcuts("student-1");
  expect(useUserShortcutsStore.getState().shortcuts).toEqual([next]);
});

it("never gives one student another's saved shortcuts", async () => {
  read.mockResolvedValueOnce([next]);
  await loadUserShortcuts("student-1");
  read.mockRejectedValueOnce(new Error("offline"));
  await loadUserShortcuts("student-2");
  expect(useUserShortcutsStore.getState()).toEqual({ userId: "student-2", shortcuts: [] });
});

it("drops a read that answers after the student changed", async () => {
  let answer!: (value: typeof next[]) => void;
  read.mockReturnValueOnce(new Promise(resolve => { answer = resolve; }));
  const first = loadUserShortcuts("student-1");
  read.mockResolvedValueOnce([prev]);
  await loadUserShortcuts("student-2");
  answer([next]);
  await first;
  expect(useUserShortcutsStore.getState()).toEqual({ userId: "student-2", shortcuts: [prev] });
  expect(read.mock.calls[0][0]?.aborted).toBe(true);
});
