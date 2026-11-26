import { BaseWindow, View, WebContentsView, app, nativeTheme, shell, systemPreferences } from "electron";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { BlockedKind } from "@shared/contracts/resources";
import { guardContents } from "../navigation/enforcement";
import {
  createResourcePolicy,
  type ResourcePolicy,
} from "../navigation/resource-policy";
import {
  CONTROLS_HEIGHT,
  FRAME,
  getPageBounds,
  hasTitleStrip,
  type AppWindow,
} from "./app-window";
import { frameTheme, supportsMica, type FrameTheme } from "./frame-theme";
import { createTitleBar } from "./title-bar";
let mainWindow: AppWindow | null = null;
interface RestrictionGuard {
  active(): boolean;
  documentLost(): void;
  policy?(): ResourcePolicy;
  report?(kind: BlockedKind, url: string): void;
}
let restrictionGuard: RestrictionGuard = {
  active: () => false,
  documentLost: () => {},
};
export function setRestrictionGuard(guard: RestrictionGuard) {
  restrictionGuard = guard;
}
export function getMainWindow(): AppWindow | null {
  return mainWindow;
}

/** The frame follows the machine's Windows theme (light / dark / High Contrast), with Mica where supported. */
export function currentFrameTheme(): FrameTheme {
  const highContrast = nativeTheme.shouldUseHighContrastColors;
  const systemColors = highContrast && process.platform === "win32"
    ? { window: systemPreferences.getColor("window"), windowText: systemPreferences.getColor("window-text") }
    : undefined;
  return frameTheme({
    dark: nativeTheme.shouldUseDarkColors,
    highContrast,
    mica: supportsMica(process.platform, process.getSystemVersion?.() ?? ""),
    systemColors,
  });
}

/** Native window controls drawn over the title strip, in the frame's colours. */
const titleBarOverlay = (theme: FrameTheme) => ({
  color: theme.controls,
  symbolColor: theme.text,
  height: CONTROLS_HEIGHT,
});

export function createWindow(kiosk: boolean): void {
  // A BaseWindow so the page can be inset: the window background is the frame, a rounded
  // edge view draws the 1 px border, and the page view sits on top with rounded corners.
  // The native title bar is hidden; a title strip in the frame colour takes its place and
  // the native minimize / maximize / close buttons are drawn over it (titleBarOverlay).
  // The frame (Mica or solid) follows the Windows theme, not the app theme.
  let theme = currentFrameTheme();
  const win = new BaseWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    kiosk,
    autoHideMenuBar: true,
    backgroundColor: theme.background,
    backgroundMaterial: theme.material,
    title: "LearnAble",
    titleBarStyle: "hidden",
    titleBarOverlay: titleBarOverlay(theme),
    // Packaged builds also carry it in the .exe; this covers the title bar and the dev taskbar.
    icon: app.isPackaged
      ? path.join(process.resourcesPath, "icon.ico")
      : path.join(import.meta.dirname, "../../build/icon.ico"),
  });
  const page = new WebContentsView({
    webPreferences: {
      preload: path.join(import.meta.dirname, "../preload/index.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Bản phòng thi không bao giờ mở được DevTools.
      devTools: !app.isPackaged,
    },
  });
  const edge = new View();
  edge.setBackgroundColor(theme.edge);
  edge.setBorderRadius(FRAME.radius + FRAME.edge);
  page.setBorderRadius(FRAME.radius);
  const titleBar = createTitleBar(
    { text: theme.text, title: "LearnAble" },
    () => {
      if (!page.webContents.isDestroyed()) page.webContents.focus();
    },
  );
  win.contentView.addChildView(titleBar.view);
  win.contentView.addChildView(edge);
  win.contentView.addChildView(page);
  const layout = () => {
    const strip = hasTitleStrip(win);
    titleBar.view.setVisible(strip);
    if (strip)
      titleBar.view.setBounds({
        x: 0,
        y: 0,
        width: win.getContentBounds().width,
        height: FRAME.titleBar,
      });
    const bounds = getPageBounds(win);
    edge.setBounds({
      x: bounds.x - FRAME.edge,
      y: bounds.y - FRAME.edge,
      width: bounds.width + 2 * FRAME.edge,
      height: bounds.height + 2 * FRAME.edge,
    });
    page.setBounds(bounds);
  };
  layout();
  win.on("resize", layout);
  win.on("enter-full-screen", layout);
  win.on("leave-full-screen", layout);
  // A BrowserWindow did these for its own page: keyboard focus follows the window (screen readers
  // and keyboard users land in the page), and the page closes with the window.
  win.on("focus", () => {
    if (!page.webContents.isDestroyed()) page.webContents.focus();
  });
  // The window title follows the page's <title>: on the strip, and natively for Alt+Tab, the
  // taskbar and screen readers.
  page.webContents.on("page-title-updated", (_event, title) => {
    if (win.isDestroyed() || !title) return;
    win.setTitle(title);
    titleBar.update({ title });
  });
  // Windows theme changes (light/dark, High Contrast) recolour the frame while the app runs.
  const applyTheme = () => {
    if (win.isDestroyed()) return;
    theme = currentFrameTheme();
    win.setBackgroundMaterial(theme.material);
    win.setBackgroundColor(theme.background);
    edge.setBackgroundColor(theme.edge);
    win.setTitleBarOverlay(titleBarOverlay(theme));
    titleBar.update({ text: theme.text });
  };
  nativeTheme.on("updated", applyTheme);
  win.on("closed", () => {
    nativeTheme.removeListener("updated", applyTheme);
    if (!page.webContents.isDestroyed()) page.webContents.close();
    titleBar.close();
    if (mainWindow === appWindow) mainWindow = null;
  });
  const appWindow = Object.defineProperty(win, "webContents", {
    value: page.webContents,
    enumerable: true,
  }) as AppWindow;
  mainWindow = appWindow;

  // Chỉ ở lại trong app: chặn điều hướng khung chính sang origin khác (kéo thả
  // link, location.href…). Đổi route hash không đi qua will-navigate.
  const appUrl = process.env.ELECTRON_RENDERER_URL;
  page.webContents.on("will-navigate", (event, url) => {
    // Restricted navigation is cancelled and reported by the navigation guard below.
    if (restrictionGuard.active()) return;
    const inApp = appUrl ? url.startsWith(appUrl) : url.startsWith("file://");
    if (!inApp) event.preventDefault();
  });
  page.webContents.on(
    "did-start-navigation",
    (_event, _url, inPlace, mainFrame) => {
      if (mainFrame && !inPlace && restrictionGuard.active())
        restrictionGuard.documentLost();
    },
  );

  // Kiosk dev không có menu → mất F12; giữ F12 bật/tắt DevTools khi chưa đóng gói.
  if (kiosk && !app.isPackaged) {
    page.webContents.on("before-input-event", (event, input) => {
      if (
        input.type === "keyDown" &&
        input.key === "F12" &&
        !restrictionGuard.active()
      ) {
        mainWindow?.webContents.toggleDevTools();
        event.preventDefault();
      }
    });
  }

  // Shown once the page has loaded (BrowserWindow's ready-to-show has no WebContents equivalent).
  let shown = false;
  const showWhenReady = () => {
    if (shown || win.isDestroyed()) return;
    shown = true;
    win.show();
    page.webContents.focus();
  };
  page.webContents.once("did-finish-load", showWhenReady);

  // Restricted: navigation, redirects, frames and popups are denied and reported; the system browser never opens.
  // Link ngoài (hướng dẫn cài giọng đọc…) chỉ mở bằng trình duyệt hệ thống khi KHÔNG bị hạn chế.
  const emptyPolicy = createResourcePolicy(
    { app: [], resources: [], api: [], media: [], authentication: [] },
    { appUrl: getRendererUrl() },
  );
  guardContents(page.webContents, {
    context: "app",
    restricted: () => restrictionGuard.active(),
    policy: () => restrictionGuard.policy?.() ?? emptyPolicy,
    report: (kind, url) => restrictionGuard.report?.(kind, url),
    unrestrictedPopup: (url) => {
      if (url.startsWith("https://")) shell.openExternal(url);
    },
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void page.webContents.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void page.webContents.loadFile(
      path.join(import.meta.dirname, "../renderer/index.html"),
    );
  }
}

export function getRendererUrl(): string {
  return (
    process.env.ELECTRON_RENDERER_URL ??
    pathToFileURL(path.join(import.meta.dirname, "../renderer/index.html")).href
  );
}
