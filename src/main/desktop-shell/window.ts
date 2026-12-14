import { BrowserWindow, app, shell } from "electron";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { BlockedKind } from "@shared/contracts/resources";
import { guardContents } from "../navigation/enforcement";
import { createResourcePolicy, type ResourcePolicy } from "../navigation/resource-policy";
let mainWindow: BrowserWindow | null = null;
interface RestrictionGuard { active(): boolean; documentLost(): void; policy?(): ResourcePolicy; report?(kind: BlockedKind, url: string): void }
let restrictionGuard: RestrictionGuard = { active: () => false, documentLost: () => {} };
export function setRestrictionGuard(guard: RestrictionGuard) { restrictionGuard = guard; }
export function getMainWindow(): BrowserWindow | null { return mainWindow; }
export function createWindow(kiosk: boolean): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    kiosk,
    autoHideMenuBar: true,
    title: "LearnAble",
    // Packaged builds also carry it in the .exe; this covers the title bar and the dev taskbar.
    icon: app.isPackaged
      ? path.join(process.resourcesPath, "icon.ico")
      : path.join(import.meta.dirname, "../../build/icon.ico"),
    webPreferences: {
      preload: path.join(import.meta.dirname, "../preload/index.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Bản phòng thi không bao giờ mở được DevTools.
      devTools: !app.isPackaged,
    },
  });

  // Chỉ ở lại trong app: chặn điều hướng khung chính sang origin khác (kéo thả
  // link, location.href…). Đổi route hash không đi qua will-navigate.
  const appUrl = process.env.ELECTRON_RENDERER_URL;
  mainWindow.webContents.on("will-navigate", (event, url) => {
    // Restricted navigation is cancelled and reported by the navigation guard below.
    if (restrictionGuard.active()) return;
    const inApp = appUrl ? url.startsWith(appUrl) : url.startsWith("file://");
    if (!inApp) event.preventDefault();
  });
  mainWindow.webContents.on("did-start-navigation", (_event, _url, inPlace, mainFrame) => {
    if (mainFrame && !inPlace && restrictionGuard.active()) restrictionGuard.documentLost();
  });

  // Kiosk dev không có menu → mất F12; giữ F12 bật/tắt DevTools khi chưa đóng gói.
  if (kiosk && !app.isPackaged) {
    mainWindow.webContents.on("before-input-event", (event, input) => {
      if (input.type === "keyDown" && input.key === "F12" && !restrictionGuard.active()) {
        mainWindow?.webContents.toggleDevTools();
        event.preventDefault();
      }
    });
  }

  mainWindow.on("ready-to-show", () => mainWindow?.show());

  // Restricted: navigation, redirects, frames and popups are denied and reported; the system browser never opens.
  // Link ngoài (hướng dẫn cài giọng đọc…) chỉ mở bằng trình duyệt hệ thống khi KHÔNG bị hạn chế.
  const emptyPolicy = createResourcePolicy({ app: [], resources: [], api: [], media: [], authentication: [] }, { appUrl: getRendererUrl() });
  guardContents(mainWindow.webContents, {
    context: "app",
    restricted: () => restrictionGuard.active(),
    policy: () => restrictionGuard.policy?.() ?? emptyPolicy,
    report: (kind, url) => restrictionGuard.report?.(kind, url),
    unrestrictedPopup: url => { if (url.startsWith("https://")) shell.openExternal(url); },
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    mainWindow.loadFile(
      path.join(import.meta.dirname, "../renderer/index.html"),
    );
  }
}


export function getRendererUrl(): string {
  return process.env.ELECTRON_RENDERER_URL ?? pathToFileURL(path.join(import.meta.dirname, "../renderer/index.html")).href;
}
