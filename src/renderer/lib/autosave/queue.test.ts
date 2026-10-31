import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { AutosaveQueue } from "./queue";
import { openAnswerStorage, type AnswerStorage } from "./answerStorage";

const legacyRow = { key: "session:q", sessionId: "session", questionId: "q", optionId: "A", updatedAt: "2026-10-31T03:00:00.000Z", synced: 1 };
async function seedLegacy() {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("learnable-exam", 1);
    request.onupgradeneeded = () => { const store = request.result.createObjectStore("answers", { keyPath: "key" }); store.createIndex("bySession", "sessionId"); };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction("answers", "readwrite");
      tx.objectStore("answers").put(legacyRow);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  });
}
async function readLegacy(key = legacyRow.key) {
  const db = await new Promise<IDBDatabase>((resolve) => { const req = indexedDB.open("learnable-exam"); req.onsuccess = () => resolve(req.result); });
  try { return await new Promise<Record<string, unknown> | undefined>((resolve) => { const req = db.transaction("answers").objectStore("answers").get(key); req.onsuccess = () => resolve(req.result); }); }
  finally { db.close(); }
}

function deferred() { let resolve!: () => void; const promise = new Promise<void>((done) => { resolve = done; }); return { promise, resolve }; }
const queues: AutosaveQueue[] = [];
const stores: AnswerStorage[] = [];
function create(options: Partial<ConstructorParameters<typeof AutosaveQueue>[0]> = {}) {
  const queue = new AutosaveQueue({ sessionId: "session", candidateId: "student", flush: vi.fn(async () => {}), onStatus: vi.fn(), ...options });
  queues.push(queue); return queue;
}
async function storage(candidate = "student", session = "session") {
  const store = await openAnswerStorage(candidate, session); stores.push(store); return store;
}
beforeEach(() => { vi.stubGlobal("indexedDB", new IDBFactory()); vi.spyOn(navigator, "onLine", "get").mockReturnValue(true); });
afterEach(() => { queues.splice(0).forEach((queue) => queue.dispose()); stores.splice(0).forEach((store) => store.close()); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("revision-safe autosave", () => {
  it("recovers confirmed legacy answers without deleting originals, then acknowledges the scoped copy", async () => {
    await seedLegacy(); const queue = create();
    await expect(queue.init()).rejects.toThrow(/ownership verification/);
    await queue.recoverLegacy([{ id: "q", optionIds: ["A", "B"] }]); queue.dispose();
    const store = await storage();
    expect(await store.read()).toMatchObject([{ candidateId: "student", optionId: "A", updatedAt: legacyRow.updatedAt, synced: 0 }]);
    expect(await readLegacy()).toMatchObject({ ...legacyRow, legacyOwnerId: "student" });
    expect(await (await storage("another-student")).read()).toEqual([]);
    const flush = vi.fn(async () => {}), recovered = create({ flush });
    expect(await recovered.init()).toEqual({ q: "A" }); await recovered.waitForSaved();
    expect(flush).toHaveBeenCalledWith({ questionId: "q", optionId: "A", clientTimestamp: legacyRow.updatedAt });
    expect(await store.read()).toMatchObject([{ optionId: "A", synced: 1 }]);
  });

  it("retains all legacy data unchanged when it does not match current server options", async () => {
    await seedLegacy(); const store = await storage();
    await expect(store.recoverLegacy!([{ id: "q", optionIds: ["different-id"] }])).rejects.toThrow(/do not match/);
    expect(await readLegacy()).toEqual(legacyRow);
    await expect(store.read()).rejects.toThrow(/ownership verification/);
  });

  it("rolls back the scoped copy when archiving the original fails", async () => {
    await seedLegacy(); const store = await storage();
    const originalPut = IDBObjectStore.prototype.put;
    const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, value, key) {
      if (value.legacyOwnerId) throw new Error("quota exceeded");
      return key === undefined ? originalPut.call(this, value) : originalPut.call(this, value, key);
    });
    await expect(store.recoverLegacy!([{ id: "q", optionIds: ["A", "B"] }])).rejects.toThrow("quota exceeded");
    put.mockRestore();
    expect(await readLegacy()).toEqual(legacyRow);
    expect(await readLegacy(JSON.stringify(["student", "session", "q"]))).toBeUndefined();
  });

  it("preserves an existing scoped answer and makes repeated recovery idempotent", async () => {
    await seedLegacy(); const store = await storage();
    const current = { key: JSON.stringify(["student", "session", "q"]), candidateId: "student", sessionId: "session", questionId: "q", optionId: "B", updatedAt: legacyRow.updatedAt, revision: "newer", synced: 1 as const };
    await store.put(current);
    await store.recoverLegacy!([{ id: "q", optionIds: ["A", "B"] }]);
    await store.recoverLegacy!([{ id: "q", optionIds: ["A", "B"] }]);
    expect(await store.read()).toEqual([current]);
    expect(await readLegacy()).toMatchObject({ ...legacyRow, legacyOwnerId: "student" });
  });

  it("does not overwrite a newer local revision when an older network save completes", async () => {
    const first = deferred(), second = deferred();
    const flush = vi.fn().mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);
    const queue = create({ flush }); await queue.init();
    await queue.enqueue("q", "A"); await waitFor(() => expect(flush).toHaveBeenCalledTimes(1));
    await queue.enqueue("q", "B"); first.resolve();
    await waitFor(() => expect(flush).toHaveBeenCalledTimes(2));
    const store = await storage();
    expect(await store.read()).toMatchObject([{ optionId: "B", synced: 0 }]);
    second.resolve(); await queue.waitForSaved();
    expect(await store.read()).toMatchObject([{ optionId: "B", synced: 1 }]);
  });
  it("waits for a final local commit before reporting all answers saved", async () => {
    const store = await storage(), gate = deferred();
    const flush = vi.fn(async () => {});
    const queue = create({ flush, openStorage: async () => ({ ...store, put: async (row) => { await gate.promise; await store.put(row); } }) });
    await queue.init();
    const writing = queue.enqueue("q", "B");
    let finished = false;
    const saving = queue.waitForSaved().then(() => { finished = true; });
    await Promise.resolve(); expect(finished).toBe(false); expect(flush).not.toHaveBeenCalled();
    gate.resolve(); await writing; await saving;
    expect(flush).toHaveBeenCalledWith(expect.objectContaining({ questionId: "q", optionId: "B" }));
  });
  it("retains a failed local write and retries it before submission can proceed", async () => {
    const store = await storage(), onStorageError = vi.fn();
    const put = vi.fn().mockRejectedValueOnce(new Error("quota")).mockImplementation((row) => store.put(row));
    const queue = create({ onStorageError, openStorage: async () => ({ ...store, put }) }); await queue.init();
    await expect(queue.enqueue("q", "B")).rejects.toThrow("quota");
    await expect(queue.waitForSaved()).rejects.toThrow("quota");
    await queue.retry();
    expect(await store.read()).toMatchObject([{ optionId: "B", synced: 1 }]);
    expect(onStorageError).toHaveBeenLastCalledWith(null);
  });
  it("keeps offline writes and drains them on reconnection", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const flush = vi.fn(async () => {}), queue = create({ flush }); await queue.init();
    await queue.enqueue("q", "A"); await expect(queue.waitForSaved()).rejects.toThrow(/connection/);
    expect(flush).not.toHaveBeenCalled();
    online.mockReturnValue(true); window.dispatchEvent(new Event("online"));
    await waitFor(() => expect(flush).toHaveBeenCalledTimes(1)); await queue.waitForSaved();
  });
  it("recovers a local acknowledgement failure even after the write buffer is empty", async () => {
    const store = await storage();
    const acknowledge = vi.fn().mockRejectedValueOnce(new Error("transaction failed")).mockImplementation((row) => store.acknowledge(row));
    const queue = create({ openStorage: async () => ({ ...store, acknowledge }) }); await queue.init();
    await queue.enqueue("q", "A"); await expect(queue.waitForSaved()).rejects.toThrow("transaction failed");
    await queue.retry(); expect(await store.read()).toMatchObject([{ optionId: "A", synced: 1 }]);
  });
  it("scopes answers by candidate and session and restores the acknowledged selection", async () => {
    const queue = create(); await queue.init(); await queue.enqueue("q", "B"); await queue.waitForSaved(); queue.dispose();
    expect(await create().init()).toEqual({ q: "B" });
    expect(await create({ candidateId: "another-student" }).init()).toEqual({});
    expect(await create({ sessionId: "another-session" }).init()).toEqual({});
  });
  it("does not acknowledge or publish late network work after disposal", async () => {
    const gate = deferred(), onStatus = vi.fn();
    const flush = vi.fn(() => gate.promise);
    const queue = create({ flush, onStatus }); await queue.init(); await queue.enqueue("q", "A");
    await waitFor(() => expect(flush).toHaveBeenCalledTimes(1));
    const saving = queue.waitForSaved(); queue.dispose(); const count = onStatus.mock.calls.length;
    gate.resolve(); await expect(saving).rejects.toThrow(/closed/);
    expect(onStatus).toHaveBeenCalledTimes(count);
    expect(await (await storage()).read()).toMatchObject([{ synced: 0 }]);
  });
  it("surfaces an initialization failure", async () => {
    const onStorageError = vi.fn();
    const queue = create({ openStorage: async () => { throw new Error("blocked"); }, onStorageError });
    await expect(queue.init()).rejects.toThrow("blocked"); expect(onStorageError).toHaveBeenCalledWith(expect.any(Error));
  });
  it("retains legacy answers and reports that ownership must be verified", async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("learnable-exam", 1);
      request.onupgradeneeded = () => { const store = request.result.createObjectStore("answers", { keyPath: "key" }); store.createIndex("bySession", "sessionId"); };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction("answers", "readwrite");
        tx.objectStore("answers").put({ key: "session:q", sessionId: "session", questionId: "q", optionId: "A", synced: 0 });
        tx.oncomplete = () => { db.close(); resolve(); };
      };
    });
    await expect(create().init()).rejects.toThrow(/ownership verification/);
    const db = await new Promise<IDBDatabase>((resolve) => { const req = indexedDB.open("learnable-exam"); req.onsuccess = () => resolve(req.result); });
    const row = await new Promise<unknown>((resolve) => { const req = db.transaction("answers").objectStore("answers").get("session:q"); req.onsuccess = () => resolve(req.result); });
    expect(row).toMatchObject({ optionId: "A", synced: 0 }); db.close();
  });
});
