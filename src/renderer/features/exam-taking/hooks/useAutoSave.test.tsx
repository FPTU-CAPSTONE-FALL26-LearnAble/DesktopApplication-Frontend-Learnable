import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { useAutoSave } from "./useAutoSave";

const api = vi.hoisted(() => ({ saveAnswer: vi.fn() }));
vi.mock("@/api/exam", () => api);
beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory()); vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  api.saveAnswer.mockReset().mockResolvedValue({ saved: true });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("autosave hook recovery and isolation", () => {
  it("rehydrates confirmed legacy answers after recovery without reloading the route", async () => {
    const timestamp = "2026-10-31T03:00:00.000Z";
    await new Promise<void>((resolve) => {
      const req = indexedDB.open("learnable-exam", 1);
      req.onupgradeneeded = () => { const store = req.result.createObjectStore("answers", { keyPath: "key" }); store.createIndex("bySession", "sessionId"); };
      req.onsuccess = () => {
        const db = req.result, tx = db.transaction("answers", "readwrite");
        tx.objectStore("answers").put({ key: "s:q", sessionId: "s", questionId: "q", optionId: "server-B", updatedAt: timestamp, synced: 0 });
        tx.oncomplete = () => { db.close(); resolve(); };
      };
    });
    const { result } = renderHook(() => useAutoSave("s", "a"));
    await waitFor(() => expect(result.current.error?.message).toMatch(/ownership verification/));
    await act(async () => { await result.current.recoverLegacy([{ id: "q", optionIds: ["server-A", "server-B"] }]); });
    await waitFor(() => expect(result.current.rehydrated).toBe(true));
    await waitFor(() => expect(result.current.saveState).toBe("saved"));
    expect(result.current.error).toBeNull(); expect(result.current.answers).toEqual({ q: "server-B" });
    expect(api.saveAnswer).toHaveBeenCalledWith("s", { questionId: "q", optionId: "server-B", clientTimestamp: timestamp }, false);
  });

  it("clears old answers immediately on a scope change and ignores late network work", async () => {
    let finish!: () => void;
    api.saveAnswer.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    const { result, rerender } = renderHook(({ session, candidate }) => useAutoSave(session, candidate), { initialProps: { session: "s1", candidate: "a" } });
    await waitFor(() => expect(result.current.rehydrated).toBe(true));
    act(() => result.current.setAnswer("old", "A")); await waitFor(() => expect(api.saveAnswer).toHaveBeenCalledTimes(1));
    rerender({ session: "s2", candidate: "b" });
    expect(result.current.answers).toEqual({}); expect(result.current.rehydrated).toBe(false);
    await waitFor(() => expect(result.current.rehydrated).toBe(true));
    act(() => result.current.setAnswer("new", "B"));
    await act(async () => { await result.current.waitForSaved(); });
    await act(async () => { finish(); await Promise.resolve(); });
    expect(result.current.answers).toEqual({ new: "B" }); expect(result.current.saveState).toBe("saved");
    expect(api.saveAnswer).toHaveBeenLastCalledWith("s2", expect.objectContaining({ questionId: "new", optionId: "B" }), false);
  });
  it("surfaces failed initialization and can retry without mounting a new route", async () => {
    vi.stubGlobal("indexedDB", { open: () => { throw new Error("denied"); } });
    const { result } = renderHook(() => useAutoSave("s", "a"));
    await waitFor(() => expect(result.current.error?.message).toBe("denied")); expect(result.current.rehydrated).toBe(false);
    vi.stubGlobal("indexedDB", new IDBFactory());
    await act(async () => { await result.current.retry(); });
    await waitFor(() => expect(result.current.rehydrated).toBe(true)); expect(result.current.error).toBeNull();
  });
});
