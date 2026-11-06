import { runAuthOperation } from "../sessionQueue";
import { create } from "zustand";
import type { User } from "@shared/domain/auth";
import { tokenStore } from "@/lib/auth/tokenStore";

interface AuthState {
  user: User | null;
  setUser: (user: User) => void;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>()(
    (set) => ({
      user: null,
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
