import { BrowserWindow, app, shell } from "electron";
import path from "node:path";
import { pathToFileURL } from "node:url";
let mainWindow: BrowserWindow | null = null;
let restrictionGuard = { active: () => false, documentLost: () => {} };
export function setRestrictionGuard(guard: typeof restrictionGuard) { restrictionGuard = guard; }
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
    if (restrictionGuard.active()) { event.preventDefault(); return; }
    const inApp = appUrl ? url.startsWith(appUrl) : url.startsWith("file://");
    if (!inApp) event.preventDefault();
  });
  mainWindow.webContents.on("did-start-navigation", (_event, _url, inPlace, mainFrame) => {
    if (mainFrame && !inPlace && restrictionGuard.active()) restrictionGuard.documentLost();
  });

  // Kiosk dev không có menu → mất F12; giữ F12 bật/tắt DevTools khi chưa đóng gói.
  if (kiosk && !app.isPackaged) {
    mainWindow.webContents.on("before-input-event", (event, input) => {
      if (input.type === "keyDown" && input.key === "F12") {
        mainWindow?.webContents.toggleDevTools();
        event.preventDefault();
      }
    });
  }

  mainWindow.on("ready-to-show", () => mainWindow?.show());

  // Link ngoài (hướng dẫn cài giọng đọc…) mở bằng trình duyệt hệ thống, không mở trong app
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (restrictionGuard.active()) return { action: "deny" };
    if (url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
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
