import type { LearnableApi } from "@shared/contracts/desktop-api";
import type { RenewalOutcome, SignInPair } from "@shared/contracts/auth";

/**
 * The exam window's view of main's sign-in session. It reads the current access token, hands main a freshly issued
 * pair, and asks main to renew a refused token. It never holds a refresh token and never renews by itself.
 */
export interface TokenStore {
  initialize(): Promise<void>;
  get(): Promise<string | null>;
  set(pair: SignInPair): Promise<void>;
  /** Main renews once and says whether to retry with a new token, give up the sign-in, or wait for the exam service. */
  renew(refused: string): Promise<RenewalOutcome>;
  clear(): Promise<void>;
}
type TokenBridge = Pick<LearnableApi, "readToken" | "writeToken" | "renewToken" | "clearToken">;
interface Options {
  getBridge: () => TokenBridge | undefined;
  legacyStorage: Pick<Storage, "getItem" | "removeItem">;
  allowMemory?: boolean;
}
const LEGACY_KEY = "learnable.auth.token";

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
    // A sign-in an old version left in browser storage has no refresh token and cannot become a session: drop it.
    if (bridge() && legacyStorage.getItem(LEGACY_KEY) !== null) legacyStorage.removeItem(LEGACY_KEY);
    initialized = true;
  }
  return {
    initialize: () => run(initialize),
    get: () => run(async () => { await initialize(); const api = bridge(); return api ? api.readToken() : memory; }),
    set: (pair) => run(async () => { await initialize(); const api = bridge(); if (api) await api.writeToken(pair); else memory = pair.accessToken; }),
    // Not queued behind other operations: main serializes renewal itself, and a waiting read must not block it.
    renew: async (refused) => { const api = bridge(); return api ? api.renewToken(refused) : { kind: "refused" }; },
    clear: () => run(async () => {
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
    return typeof api?.readToken === "function" && typeof api.writeToken === "function" && typeof api.renewToken === "function" && typeof api.clearToken === "function" ? api : undefined;
  },
  legacyStorage: { getItem: (key) => localStorage.getItem(key), removeItem: (key) => localStorage.removeItem(key) },
  allowMemory: import.meta.env.MODE === "test" || (import.meta.env.DEV && import.meta.env.VITE_BROWSER_DEMO === "true"),
});
