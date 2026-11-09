import type { LearnableApi } from "@shared/contracts/desktop-api";

export interface TokenStore {
  initialize(): Promise<void>;
  get(): Promise<string | null>;
  set(token: string): Promise<void>;
  clear(): Promise<void>;
}
type TokenBridge = Pick<LearnableApi, "readToken" | "writeToken" | "clearToken">;
interface Options {
  getBridge: () => TokenBridge | undefined;
  legacyStorage: Pick<Storage, "getItem" | "removeItem">;
  allowMemory?: boolean;
}
const LEGACY_KEY = "learnable.auth.token";

/** Migration is retryable; delete the legacy token only after successful encryption. */
export function createTokenStore({ getBridge, legacyStorage, allowMemory = false }: Options): TokenStore {
  let initialized = false;
  let memory: string | null = null;
  let pending: Promise<unknown> = Promise.resolve();
  function run<T>(operation: () => Promise<T>): Promise<T> {
    const next = pending.then(operation);
    pending = next.catch(() => {});
    return next;
  }
  function bridge(): TokenBridge | undefined {
    const api = getBridge();
    if (!api && !allowMemory) throw new Error("Secure desktop sign-in is unavailable.");
    return api;
  }
  async function initialize(): Promise<void> {
    if (initialized) return;
    const api = bridge();
    if (api) {
      const saved = await api.readToken();
      const legacy = legacyStorage.getItem(LEGACY_KEY);
      if (saved === null && legacy !== null) await api.writeToken(legacy);
      if (legacy !== null) legacyStorage.removeItem(LEGACY_KEY);
    }
    initialized = true;
  }
  return {
    initialize: () => run(initialize),
    get: () => run(async () => { await initialize(); const api = bridge(); return api ? api.readToken() : memory; }),
    set: (token) => run(async () => { await initialize(); const api = bridge(); if (api) await api.writeToken(token); else memory = token; }),
    clear: () => run(async () => {
      // A corrupt credential must be clearable even when migration cannot read it.
      const api = bridge();
      if (api) {
        await api.clearToken();
        if (legacyStorage.getItem(LEGACY_KEY) !== null) legacyStorage.removeItem(LEGACY_KEY);
      } else memory = null;
      initialized = true;
    }),
  };
}
export const tokenStore = createTokenStore({
  getBridge: () => {
    const api = window.learnable;
    return typeof api?.readToken === "function" && typeof api.writeToken === "function" && typeof api.clearToken === "function" ? api : undefined;
  },
  legacyStorage: { getItem: (key) => localStorage.getItem(key), removeItem: (key) => localStorage.removeItem(key) },
  allowMemory: import.meta.env.MODE === "test" || (import.meta.env.DEV && import.meta.env.VITE_BROWSER_DEMO === "true"),
});
