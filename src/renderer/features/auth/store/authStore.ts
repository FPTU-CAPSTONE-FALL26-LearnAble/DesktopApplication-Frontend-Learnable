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
  setUser: (user: User) => void;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>()(
    (set) => ({
      user: null,
      passwordChangeRequired: false,
      signInEnded: false,
      setUser: (user) => set({ user }),
      logout: () => runAuthOperation(async () => {
        await tokenStore.clear();
        set({ user: null });
      }),
    }),
);

export async function isAuthenticated(): Promise<boolean> {
  return useAuthStore.getState().user !== null && (await tokenStore.get()) !== null;
}
