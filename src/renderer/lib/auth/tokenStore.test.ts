import { describe, expect, it, vi } from "vitest";
import { createTokenStore } from "./tokenStore";

function setup(saved: string | null = null, legacy: string | null = "legacy") {
  const storage = { getItem: vi.fn(() => legacy), removeItem: vi.fn(() => { legacy = null; }) };
  const bridge = {
    readToken: vi.fn(async () => saved),
    writeToken: vi.fn(async (value: string) => { saved = value; }),
    clearToken: vi.fn(async () => { saved = null; }),
  };
  const store = createTokenStore({ getBridge: () => bridge, legacyStorage: storage });
  return { store, bridge, storage };
}
describe("secure renderer token adapter", () => {
  it("awaits successful legacy persistence before removal and migrates once", async () => {
    const { store, bridge, storage } = setup();
    let finish!: () => void;
    bridge.writeToken.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    const pending = store.initialize();
    await vi.waitFor(() => expect(bridge.writeToken).toHaveBeenCalledWith("legacy"));
    expect(storage.removeItem).not.toHaveBeenCalled();
    finish(); await pending; await store.initialize();
    expect(storage.removeItem).toHaveBeenCalledOnce();
    expect(bridge.writeToken).toHaveBeenCalledOnce();
  });
  it("keeps secure storage authoritative when both copies exist", async () => {
    const { store, bridge, storage } = setup("secure", "old");
    await expect(store.get()).resolves.toBe("secure");
    expect(bridge.writeToken).not.toHaveBeenCalled();
    expect(storage.removeItem).toHaveBeenCalledOnce();
  });
  it("retains the legacy token after failed persistence and retries safely", async () => {
    const { store, bridge, storage } = setup();
    bridge.writeToken.mockRejectedValueOnce(new Error("vault unavailable"));
    await expect(store.initialize()).rejects.toThrow("vault unavailable");
    expect(storage.removeItem).not.toHaveBeenCalled();
    await store.initialize();
    await expect(store.get()).resolves.toBe("legacy");
    expect(storage.removeItem).toHaveBeenCalledOnce();
  });
  it("orders writes and clear so later reads cannot see an old token", async () => {
    const { store } = setup(null, null);
    const operations = [store.set("first"), store.set("second"), store.clear(), store.get()];
    expect(await Promise.all(operations)).toEqual([undefined, undefined, undefined, null]);
  });
  it("fails closed without a bridge; only explicit demos/tests may use memory", async () => {
    const legacyStorage = { getItem: vi.fn(), removeItem: vi.fn() };
    const options = { getBridge: () => undefined, legacyStorage };
    await expect(createTokenStore(options).get()).rejects.toThrow("unavailable");
    const demo = createTokenStore({ ...options, allowMemory: true });
    await demo.set("demo");
    await expect(demo.get()).resolves.toBe("demo");
    await demo.clear();
    await expect(demo.get()).resolves.toBeNull();
    expect(legacyStorage.getItem).not.toHaveBeenCalled();
  });
});

it("clears an unreadable saved credential without migrating the old token", async () => {
  const { store, bridge, storage } = setup();
  bridge.readToken.mockRejectedValueOnce(new Error("cannot decrypt saved credential"));
  await expect(store.initialize()).rejects.toThrow("cannot decrypt");
  await store.clear();
  expect(bridge.clearToken).toHaveBeenCalledOnce();
  expect(bridge.writeToken).not.toHaveBeenCalled();
  expect(storage.removeItem).toHaveBeenCalledOnce();
  await expect(store.get()).resolves.toBeNull();
});
