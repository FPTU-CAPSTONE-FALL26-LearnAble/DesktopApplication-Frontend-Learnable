import { runAuthOperation } from "../sessionQueue";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { User } from "@shared/domain/auth";
import { tokenStore } from "@/lib/auth/tokenStore";

interface AuthState {
  user: User | null;
  setUser: (user: User) => void;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      setUser: (user) => set({ user }),
      logout: () => runAuthOperation(async () => {
        await tokenStore.clear();
        set({ user: null });
      }),
    }),
    { name: "learnable.auth.user" },
  ),
);

export async function isAuthenticated(): Promise<boolean> {
  return (await tokenStore.get()) !== null;
}
