import { BrowserWindow, Menu, app, session, shell } from "electron";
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

// Kiosk (toàn màn hình, không khung, không thoát bằng phím cửa sổ): bản đóng gói
// LUÔN bật; dev mặc định tắt để debug, bật bằng `npm run dev:kiosk` (--kiosk).
// Electron không chặn được phím cấp hệ điều hành (Alt+Tab, Win, Ctrl+Alt+Del) —
// khóa máy phòng thi thật cần Assigned Access / Shell Launcher của Windows.
const kiosk = app.isPackaged || process.argv.includes("--kiosk");

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    kiosk,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(import.meta.dirname, "../preload/index.mjs"),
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
    const inApp = appUrl ? url.startsWith(appUrl) : url.startsWith("file://");
    if (!inApp) event.preventDefault();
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

  // Menu mặc định mang phím tắt reload / DevTools / zoom / đóng cửa sổ — kiosk bỏ hết.
  if (kiosk) Menu.setApplicationMenu(null);

  registerIpcHandlers();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  app.quit();
});
