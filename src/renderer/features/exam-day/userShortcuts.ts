import { create } from "zustand";
import { readMyShortcuts } from "@/api/userShortcuts";
import { userShortcutListSchema, type UserShortcut } from "@shared/contracts/userShortcuts";

/** Sign-in never waits for the shortcuts; a read slower than this counts as failed. */
const READ_TIMEOUT_MS = 5000;
/** The last list read for a student on this computer, used when the exam service cannot be reached. */
const storageKey = (userId: string) => `learnable.userShortcuts.${userId}`;

interface UserShortcutsState {
  /** Whose shortcuts these are; null when nobody is signed in. */
  userId: string | null;
  shortcuts: UserShortcut[];
}

/**
 * The signed-in student's own keyboard shortcuts (FR-52), read once per sign-in. The exam service refuses changes while
 * an exam session runs, so one read before the exam is current for the whole attempt.
 */
export const useUserShortcutsStore = create<UserShortcutsState>()(() => ({ userId: null, shortcuts: [] }));

function savedShortcuts(userId: string): UserShortcut[] {
  try {
    const stored = localStorage.getItem(storageKey(userId));
    if (!stored) return [];
    const parsed = userShortcutListSchema.safeParse(JSON.parse(stored));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

let loading: { userId: string; abort: AbortController } | null = null;

/**
 * Reads the student's shortcuts. Until the read answers, and when it fails, the list last read for this student on
 * this computer stands (none the first time); a later sign-in reads again.
 */
export async function loadUserShortcuts(userId: string): Promise<void> {
  if (loading?.userId === userId) return;
  loading?.abort.abort();
  const abort = new AbortController();
  loading = { userId, abort };
  useUserShortcutsStore.setState({ userId, shortcuts: savedShortcuts(userId) });
  const timeout = setTimeout(() => abort.abort(), READ_TIMEOUT_MS);
  try {
    const shortcuts = await readMyShortcuts(abort.signal);
    if (abort.signal.aborted) return;
    useUserShortcutsStore.setState({ userId, shortcuts });
    try { localStorage.setItem(storageKey(userId), JSON.stringify(shortcuts)); } catch { /* the read list still applies */ }
  } catch {
    /* Unreachable, refused or too slow: the saved list stays. */
  } finally {
    clearTimeout(timeout);
    if (loading?.abort === abort) loading = null;
  }
}

/** Signed out: nobody's shortcuts apply. The saved list stays for the student's next sign-in. */
export function clearUserShortcuts(): void {
  loading?.abort.abort();
  loading = null;
  useUserShortcutsStore.setState({ userId: null, shortcuts: [] });
}

/** The shortcuts of `userId`, or none when they belong to someone else (or nobody is signed in). */
export function useUserShortcuts(userId: string | null | undefined): UserShortcut[] {
  return useUserShortcutsStore((state) => (userId && state.userId === userId ? state.shortcuts : NONE));
}
const NONE: UserShortcut[] = [];
