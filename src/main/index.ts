import { BrowserWindow, app, session, shell } from "electron";
import path from "node:path";
import { registerIpcHandlers } from "./ipc";

/**
 * Cứng hóa Electron cho app thi (§4):
 * contextIsolation: true, nodeIntegration: false, sandbox: true,
 * single-instance lock, KHÔNG BAO GIỜ webSecurity: false.
 */

// Một phiên thi = một cửa sổ ứng dụng duy nhất
if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(import.meta.dirname, "../preload/index.mjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.on("ready-to-show", () => mainWindow?.show());

  // Link ngoài (hướng dẫn cài giọng đọc…) mở bằng trình duyệt hệ thống, không mở trong app
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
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

app.on("second-instance", () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  // Chỉ cấp camera/mic (giám sát + cử chỉ) và chọn loa ra (FR-37 setSinkId) —
  // mọi quyền khác từ chối.
  const allowed = (permission: string): boolean =>
    permission === "media" || permission === "speaker-selection";
  session.defaultSession.setPermissionRequestHandler(
    (_wc, permission, callback) => {
      callback(allowed(permission));
    },
  );
  // setSinkId kiểm quyền đồng bộ qua check handler (không qua request handler).
  session.defaultSession.setPermissionCheckHandler((_wc, permission) =>
    allowed(permission),
  );

  registerIpcHandlers();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  app.quit();
});
