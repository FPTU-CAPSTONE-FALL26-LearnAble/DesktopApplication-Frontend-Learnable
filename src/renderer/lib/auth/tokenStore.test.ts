import { describe, expect, it, vi } from "vitest";
import { createTokenStore } from "./tokenStore";
import type { RenewalOutcome, SignInPair } from "@shared/contracts/auth";

const pairFor = (accessToken: string, refreshToken = `${accessToken}-refresh`): SignInPair => ({
  accessToken,
  refreshToken,
  accessTokenExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
});

function setup(saved: string | null = null, legacy: string | null = "legacy") {
  const storage = { getItem: vi.fn(() => legacy), removeItem: vi.fn(() => { legacy = null; }) };
  const bridge = {
    readToken: vi.fn(async () => saved),
    writeToken: vi.fn(async (pair: SignInPair) => { saved = pair.accessToken; }),
    renewToken: vi.fn(async (_refused: string): Promise<RenewalOutcome> => ({ kind: "renewed", accessToken: "renewed" })),
    clearToken: vi.fn(async () => { saved = null; }),
  };
  const store = createTokenStore({ getBridge: () => bridge, legacyStorage: storage });
  return { store, bridge, storage };
}
describe("secure renderer token adapter", () => {
  it("hands a freshly issued pair to main and reads back only the access token", async () => {
    const { store, bridge } = setup(null, null);
    const pair = pairFor("access");
    await store.set(pair);
    expect(bridge.writeToken).toHaveBeenCalledWith(pair);
    await expect(store.get()).resolves.toBe("access");
  });
  it("asks main to renew a refused token instead of renewing by itself", async () => {
    const { store, bridge } = setup("access", null);
    await expect(store.renew("access")).resolves.toEqual({ kind: "renewed", accessToken: "renewed" });
    expect(bridge.renewToken).toHaveBeenCalledWith("access");
  });
  it("discards a sign-in left in browser storage by an old version without moving it into the vault", async () => {
    const { store, bridge, storage } = setup();
    await expect(store.get()).resolves.toBeNull();
    expect(storage.removeItem).toHaveBeenCalledOnce();
    expect(bridge.writeToken).not.toHaveBeenCalled();
  });
  it("orders writes and clear so later reads cannot see an old token", async () => {
    const { store } = setup(null, null);
    const operations = [store.set(pairFor("first")), store.set(pairFor("second")), store.clear(), store.get()];
    expect(await Promise.all(operations)).toEqual([undefined, undefined, undefined, null]);
  });
  it("fails closed without a bridge; only explicit demos/tests may use memory, which never renews", async () => {
    const legacyStorage = { getItem: vi.fn(), removeItem: vi.fn() };
    const options = { getBridge: () => undefined, legacyStorage };
    await expect(createTokenStore(options).get()).rejects.toThrow("unavailable");
    const demo = createTokenStore({ ...options, allowMemory: true });
    await demo.set(pairFor("demo"));
    await expect(demo.get()).resolves.toBe("demo");
    await expect(demo.renew("demo")).resolves.toEqual({ kind: "refused" });
    await demo.clear();
    await expect(demo.get()).resolves.toBeNull();
    expect(legacyStorage.getItem).not.toHaveBeenCalled();
  });
});

it("clears an unreadable saved credential", async () => {
  const { store, bridge } = setup(null, null);
  bridge.readToken.mockRejectedValueOnce(new Error("cannot decrypt saved credential"));
  await expect(store.get()).rejects.toThrow("cannot decrypt");
  await store.clear();
  expect(bridge.clearToken).toHaveBeenCalledOnce();
  await expect(store.get()).resolves.toBeNull();
});
