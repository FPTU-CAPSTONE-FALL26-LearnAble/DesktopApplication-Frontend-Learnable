import { runAuthOperation } from "../sessionQueue";
import { create } from "zustand";
import type { User } from "@shared/domain/auth";
import { tokenStore } from "@/lib/auth/tokenStore";

interface AuthState {
  user: User | null;
  /** The server ended the saved sign-in because the account must change its password. */
  passwordChangeRequired: boolean;
  /** The exam service refused to renew the saved sign-in outside an attempt, so the student must sign in again. */
  signInEnded: boolean;
  /**
   * The sign-in issued to an account that must change its password, held in memory for the change-password screen
   * only. It is never written to the vault and is discarded when the screen is left.
   */
  passwordChange: { accessToken: string; refreshToken?: string } | null;
  /** How the last change-password screen ended, explained on the sign-in screen until the next attempt to sign in. */
  passwordChangeOutcome: "changed" | "expired" | null;
  setUser: (user: User) => void;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>()(
    (set) => ({
      user: null,
      passwordChangeRequired: false,
      signInEnded: false,
      passwordChange: null,
      passwordChangeOutcome: null,
      setUser: (user) => set({ user }),
      logout: () => runAuthOperation(async () => {
        await tokenStore.clear();
        set({ user: null, passwordChange: null });
      }),
    }),
);

export async function isAuthenticated(): Promise<boolean> {
  return useAuthStore.getState().user !== null && (await tokenStore.get()) !== null;
}
