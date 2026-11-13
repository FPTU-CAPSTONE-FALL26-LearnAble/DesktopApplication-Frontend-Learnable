// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserWindow, IpcMainInvokeEvent } from "electron";
import { IPC, MAX_TOKEN_LENGTH } from "@shared/contracts/desktop-api";

const handle = vi.hoisted(() => vi.fn());
vi.mock("electron", () => ({ ipcMain: { handle } }));
beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); });
const pair = { accessToken: "access", refreshToken: "refresh", accessTokenExpiresAt: "2031-03-09T08:15:00Z" };

async function setup() {
  const session = { token: vi.fn(async () => "stored"), refused: vi.fn(async () => ({ kind: "renewed" as const, accessToken: "renewed" })), signIn: vi.fn(async () => {}), signOut: vi.fn(async () => {}) };
  const frame = { url: "file:///app/out/renderer/index.html#/dang-nhap" };
  const sender = { mainFrame: frame };
  const window = { isDestroyed: () => false, webContents: sender };
  const getWindow = () => window as unknown as BrowserWindow;
  const { registerTokenHandlers } = await import("./ipc");
  registerTokenHandlers(session, getWindow, "file:///app/out/renderer/index.html");
  const event = { sender, senderFrame: frame } as unknown as IpcMainInvokeEvent;
  const call = (channel: string, target = event, ...args: unknown[]) => handle.mock.calls.find(([name]) => name === channel)![1](target, ...args);
  return { session, frame, event, call, register: () => registerTokenHandlers(session, getWindow, "file:///app/out/renderer/index.html") };
}
describe("token IPC", () => {
  it("registers exactly four narrow handlers once and forwards authorized calls to the sign-in session", async () => {
    const { session, call, register } = await setup();
    register();
    expect(handle).toHaveBeenCalledTimes(4);
    await expect(call(IPC.tokenRead)).resolves.toBe("stored");
    await call(IPC.tokenWrite, undefined, pair);
    await expect(call(IPC.tokenRefused, undefined, "stored")).resolves.toEqual({ kind: "renewed", accessToken: "renewed" });
    await call(IPC.tokenClear);
    expect(session.signIn).toHaveBeenCalledWith(pair);
    expect(session.refused).toHaveBeenCalledWith("stored");
    expect(session.signOut).toHaveBeenCalledOnce();
  });
  it("never hands the refresh token back to the exam window", async () => {
    const { session, call } = await setup();
    expect(typeof await call(IPC.tokenRead)).toBe("string");
    // Only the outcome and the access token cross the bridge, whatever else the session's answer carries.
    session.refused.mockResolvedValueOnce({ kind: "renewed", accessToken: "renewed", refreshToken: "secret" } as never);
    await expect(call(IPC.tokenRefused, undefined, "stored")).resolves.toStrictEqual({ kind: "renewed", accessToken: "renewed" });
    session.refused.mockResolvedValueOnce({ kind: "unreachable", refreshToken: "secret" } as never);
    await expect(call(IPC.tokenRefused, undefined, "stored")).resolves.toStrictEqual({ kind: "unreachable" });
  });
  it("rejects wrong sender, child frames, changed file and malformed frame URL", async () => {
    const { session, frame, event, call } = await setup();
    expect(() => call(IPC.tokenRead, { ...event, sender: {} } as IpcMainInvokeEvent)).toThrow("Untrusted");
    expect(() => call(IPC.tokenRead, { ...event, senderFrame: { url: frame.url } } as IpcMainInvokeEvent)).toThrow("Untrusted");
    frame.url = "file:///app/other.html";
    expect(() => call(IPC.tokenRead)).toThrow("Untrusted");
    frame.url = "file://foreign-host/app/out/renderer/index.html";
    expect(() => call(IPC.tokenRead)).toThrow("Untrusted");
    frame.url = "https://example.com/app/out/renderer/index.html";
    expect(() => call(IPC.tokenRead)).toThrow("Untrusted");
    frame.url = "not-a-url";
    expect(() => call(IPC.tokenRead)).toThrow("Untrusted");
    expect(session.token).not.toHaveBeenCalled();
  });
  it("rejects malformed, oversized, surplus and extended payloads", async () => {
    const { session, event, call } = await setup();
    for (const payload of ["token", null, {}, 10, { ...pair, accessToken: "" }, { ...pair, refreshToken: "x".repeat(MAX_TOKEN_LENGTH + 1) }, { ...pair, accessTokenExpiresAt: "soon" }, { ...pair, role: "Admin" }]) {
      expect(() => call(IPC.tokenWrite, event, payload)).toThrow("Invalid token write");
    }
    expect(() => call(IPC.tokenWrite, event, pair, "extra")).toThrow("Invalid token write");
    for (const payload of ["", "x".repeat(MAX_TOKEN_LENGTH + 1), null, {}]) expect(() => call(IPC.tokenRefused, event, payload)).toThrow("Invalid token refusal");
    expect(() => call(IPC.tokenRead, event, "path")).toThrow("Invalid token read");
    expect(() => call(IPC.tokenClear, event, "path")).toThrow("Invalid token clear");
    expect(session.signIn).not.toHaveBeenCalled();
    expect(session.refused).not.toHaveBeenCalled();
  });
});
