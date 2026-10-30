// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createTokenVault } from "./tokenVault";

vi.mock("electron", () => ({ safeStorage: {} }));
let directory: string;
beforeEach(async () => { directory = await fs.mkdtemp(path.join(os.tmpdir(), "learnable-vault-test-")); });
afterEach(async () => { await fs.rm(directory, { recursive: true, force: true }); });
function options() {
  return {
    filePath: path.join(directory, "token.enc"),
    encryption: {
      isEncryptionAvailable: vi.fn(() => true),
      encryptString: vi.fn((value: string) => Buffer.concat([Buffer.from("cipher:"), Buffer.from(value).reverse()])),
      decryptString: vi.fn((value: Buffer) => {
        if (!value.subarray(0, 7).equals(Buffer.from("cipher:"))) throw new Error("bad data");
        return Buffer.from(value.subarray(7)).reverse().toString();
      }),
    },
  };
}
describe("encrypted token vault", () => {
  it("handles no token, writes ciphertext atomically and reads after a new instance", async () => {
    const config = options();
    const vault = createTokenVault(config);
    await expect(vault.read()).resolves.toBeNull();
    await vault.write("test-token");
    expect(await fs.readFile(config.filePath)).not.toEqual(Buffer.from("test-token"));
    await expect(fs.stat(`${config.filePath}.tmp`)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(createTokenVault(config).read()).resolves.toBe("test-token");
    await vault.clear();
    await expect(vault.read()).resolves.toBeNull();
  });
  it("fails explicitly when encryption is unavailable", async () => {
    const config = options();
    config.encryption.isEncryptionAvailable.mockReturnValue(false);
    const vault = createTokenVault(config);
    await expect(vault.read()).rejects.toThrow("encryption is unavailable");
    await expect(vault.write("test-token")).rejects.toThrow("encryption is unavailable");
    expect(config.encryption.encryptString).not.toHaveBeenCalled();
  });
  it("rejects corrupt ciphertext without returning token data", async () => {
    const config = options();
    await fs.writeFile(config.filePath, "corrupted");
    await expect(createTokenVault(config).read()).rejects.toThrow("Unable to decrypt");
  });
  it("preserves the previous file on a failed write and remains usable", async () => {
    const config = options();
    const vault = createTokenVault(config);
    await vault.write("previous");
    const failing = createTokenVault({ ...config, files: { ...fs, writeFile: vi.fn().mockRejectedValue(new Error("disk full")) } });
    await expect(failing.write("new")).rejects.toThrow("Unable to save");
    await expect(vault.read()).resolves.toBe("previous");
  });
  it("serializes writes, clear and reads in invocation order", async () => {
    const vault = createTokenVault(options());
    const operations = [vault.write("first"), vault.write("second"), vault.clear(), vault.read()];
    expect(await Promise.all(operations)).toEqual([undefined, undefined, undefined, null]);
  });
});
