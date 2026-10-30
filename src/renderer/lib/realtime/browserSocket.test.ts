import { afterEach, describe, expect, it, vi } from "vitest";
import { createBrowserSocketConnector, enrollmentSocketUrl } from "./browserSocket";

const get = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/tokenStore", () => ({ tokenStore: { get } }));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe("asynchronous socket authentication", () => {
  it("awaits and encodes the token and enrollment id", async () => {
    vi.stubEnv("VITE_WS_URL", "wss://example.test/ws");
    get.mockResolvedValueOnce("a b&c");
    await expect(enrollmentSocketUrl("enrollment/1")).resolves.toBe("wss://example.test/ws/enrollments/enrollment%2F1?token=a%20b%26c");
  });
  it("does not create a socket after cleanup while token lookup is pending", async () => {
    let finish!: (url: string) => void;
    const url = vi.fn(() => new Promise<string>((resolve) => { finish = resolve; }));
    const socket = vi.fn(); vi.stubGlobal("WebSocket", socket);
    const onClose = vi.fn();
    const stop = createBrowserSocketConnector(url).connect("id", { onOpen: vi.fn(), onMessage: vi.fn(), onClose });
    await vi.waitFor(() => expect(url).toHaveBeenCalled());
    stop(); finish("wss://example.test");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(socket).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
  it("reports auth failures once so the existing port can fall back to polling", async () => {
    const onClose = vi.fn();
    createBrowserSocketConnector(async () => { throw new Error("vault failed"); }).connect("id", { onOpen: vi.fn(), onMessage: vi.fn(), onClose });
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });
});
