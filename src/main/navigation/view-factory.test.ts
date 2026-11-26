// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createResourcePolicy } from "./resource-policy";
import { FRAME } from "../desktop-shell/app-window";

const electron = vi.hoisted(() => {
  const state = { views: [] as { options: { webPreferences: Record<string, unknown> }; webContents: ReturnType<typeof contents> }[], partitions: [] as string[], sessions: [] as ReturnType<typeof fakeSession>[] };
  function contents() {
    const listeners = new Map<string, (...a: never[]) => void>();
    return { listeners, on: (n: string, l: (...a: never[]) => void) => listeners.set(n, l), setWindowOpenHandler: vi.fn(), loadURL: vi.fn(async () => {}), close: vi.fn() };
  }
  function fakeSession() {
    return { on: vi.fn(), webRequest: { onBeforeRequest: vi.fn() }, setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn(), clearStorageData: vi.fn(async () => {}) };
  }
  class WebContentsView {
    webContents = contents(); setBounds = vi.fn(); setBorderRadius = vi.fn();
    constructor(public options: { webPreferences: Record<string, unknown> }) { state.views.push(this); }
  }
  return { state, WebContentsView, session: { fromPartition: (p: string) => { state.partitions.push(p); const s = fakeSession(); state.sessions.push(s); return s; } } };
});
vi.mock("electron", () => ({ WebContentsView: electron.WebContentsView, session: electron.session }));
import { createViewFactory } from "./view-factory";

const policy = createResourcePolicy({ app: [], resources: ["https://docs.learnable.test/exam/"], api: [], media: [], authentication: [] }, { appUrl: "file:///app/index.html" });
function host() {
  return { getContentBounds: () => ({ width: 1000, height: 600 }), isFullScreen: () => false, isKiosk: () => false, isDestroyed: () => false, contentView: { addChildView: vi.fn(), removeChildView: vi.fn() } };
}

describe("resource view isolation", () => {
  it("creates an unprivileged view in its own in-memory session", () => {
    const h = host();
    const onEscape = vi.fn();
    const handle = createViewFactory({ host: h as never, policy: () => policy, report: vi.fn(), onEscape })();
    const [view] = electron.state.views;
    expect(view.options.webPreferences).toMatchObject({ sandbox: true, contextIsolation: true, nodeIntegration: false, nodeIntegrationInSubFrames: false, webSecurity: true, devTools: false });
    expect(view.options.webPreferences).not.toHaveProperty("preload");
    // The right half of the page, below the title strip and inside the margin, with the page's corners.
    const placed = view as unknown as { setBounds: ReturnType<typeof vi.fn>; setBorderRadius: ReturnType<typeof vi.fn> };
    const pageWidth = 1000 - 2 * FRAME.gap;
    expect(placed.setBounds).toHaveBeenCalledWith({ x: FRAME.gap + Math.floor(pageWidth / 2), y: FRAME.titleBar, width: Math.ceil(pageWidth / 2), height: 600 - FRAME.titleBar - FRAME.gap });
    expect(placed.setBorderRadius).toHaveBeenCalledWith(8);
    expect(electron.state.partitions[0]).toMatch(/^resource-[0-9a-f-]{36}$/);
    expect(electron.state.partitions[0]).not.toMatch(/^persist:/);
    const [resourceSession] = electron.state.sessions;
    expect(resourceSession.webRequest.onBeforeRequest).toHaveBeenCalled();
    expect(resourceSession.setPermissionRequestHandler).toHaveBeenCalled();
    expect(view.webContents.setWindowOpenHandler).toHaveBeenCalled();
    expect(h.contentView.addChildView).toHaveBeenCalledWith(view);
    const escape = { preventDefault: vi.fn() };
    (view.webContents.listeners.get("before-input-event") as (e: unknown, i: unknown) => void)(escape, { type: "keyDown", key: "Escape" });
    expect(onEscape).toHaveBeenCalled();
    handle.close(); handle.close();
    expect(h.contentView.removeChildView).toHaveBeenCalledTimes(1);
    expect(view.webContents.close).toHaveBeenCalledTimes(1);
    expect(resourceSession.clearStorageData).toHaveBeenCalled();
  });
});
