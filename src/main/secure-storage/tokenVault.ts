import { safeStorage } from "electron";
import { promises as fs } from "node:fs";
import path from "node:path";

export interface TokenVault {
  read(): Promise<string | null>;
  write(token: string): Promise<void>;
  clear(): Promise<void>;
}
interface VaultOptions {
  filePath: string;
  encryption?: Pick<typeof safeStorage, "isEncryptionAvailable" | "encryptString" | "decryptString">;
  files?: Pick<typeof fs, "readFile" | "mkdir" | "writeFile" | "rename" | "rm">;
}
/** Construct after app readiness; all reads and mutations share one ordered queue. */
export function createTokenVault({ filePath, encryption = safeStorage, files = fs }: VaultOptions): TokenVault {
  let pending: Promise<unknown> = Promise.resolve();
  function run<T>(operation: () => Promise<T>): Promise<T> {
    const next = pending.then(operation);
    pending = next.catch(() => {});
    return next;
  }
  function requireEncryption(): void {
    if (!encryption.isEncryptionAvailable()) throw new Error("Secure token encryption is unavailable.");
  }
  return {
    read: () => run(async () => {
      requireEncryption();
      let encrypted: Buffer;
      try { encrypted = await files.readFile(filePath); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw new Error("Unable to read secure sign-in storage.");
      }
      try { return encryption.decryptString(encrypted); }
      catch { throw new Error("Unable to decrypt secure sign-in storage."); }
    }),
    write: (token) => run(async () => {
      requireEncryption();
      const temporaryPath = `${filePath}.tmp`;
      try {
        const encrypted = encryption.encryptString(token);
        await files.mkdir(path.dirname(filePath), { recursive: true });
        await files.writeFile(temporaryPath, encrypted, { mode: 0o600 });
        await files.rename(temporaryPath, filePath);
      } catch {
        await files.rm(temporaryPath, { force: true }).catch(() => {});
        throw new Error("Unable to save secure sign-in storage.");
      }
    }),
    clear: () => run(async () => {
      try { await files.rm(filePath, { force: true }); }
      catch { throw new Error("Unable to clear secure sign-in storage."); }
    }),
  };
}
