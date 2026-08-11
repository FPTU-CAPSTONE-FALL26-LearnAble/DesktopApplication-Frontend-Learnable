/**
 * Cùng interface TokenStore với learnable-web (quyết định 6, §10).
 * Bản localStorage chạy trước; bản chính thức của desktop sẽ là safeStorage
 * của Electron qua IPC — thay MỘT file này, feature code không đổi.
 */
export interface TokenStore {
  get(): string | null;
  set(token: string): void;
  clear(): void;
}

const KEY = "learnable.auth.token";

export const tokenStore: TokenStore = {
  get: () => localStorage.getItem(KEY),
  set: (token) => localStorage.setItem(KEY, token),
  clear: () => localStorage.removeItem(KEY),
};
