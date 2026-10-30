// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { IPC, type LearnableApi } from "@shared/contracts/desktop-api";

const bridge = vi.hoisted(() => ({ exposeInMainWorld: vi.fn(), send: vi.fn(), invoke: vi.fn() }));
vi.mock("electron", () => ({ contextBridge: { exposeInMainWorld: bridge.exposeInMainWorld }, ipcRenderer: { send: bridge.send, invoke: bridge.invoke } }));

describe("preload bridge", () => {
  it("exposes named methods with the shared channels and no raw IPC", async () => {
    await import("./index");
    expect(bridge.exposeInMainWorld).toHaveBeenCalledOnce();
    const [name, api] = bridge.exposeInMainWorld.mock.calls[0] as [string, LearnableApi];
    expect(name).toBe("learnable");
    expect(Object.keys(api).sort()).toEqual(["clearToken", "examStarted", "examSubmitted", "readToken", "reportCameraState", "writeToken"]);
    api.examStarted(); api.examSubmitted(); api.reportCameraState("off");
    expect(bridge.send.mock.calls).toEqual([[IPC.examStarted], [IPC.examSubmitted], [IPC.cameraState, "off"]]);
    expect(api).not.toHaveProperty("ipcRenderer");
    bridge.invoke.mockResolvedValueOnce("stored");
    await expect(api.readToken()).resolves.toBe("stored");
    await api.writeToken("test-token");
    await api.clearToken();
    expect(bridge.invoke.mock.calls).toEqual([[IPC.tokenRead], [IPC.tokenWrite, "test-token"], [IPC.tokenClear]]);
  });
});
