import type { BaseWindow, Rectangle, WebContents } from "electron";

/**
 * The exam window: a BaseWindow whose page lives in an inset, rounded WebContentsView
 * (the app frame). `webContents` is that page, so code that guards, loads or messages the
 * renderer works as it did with a BrowserWindow.
 */
export type AppWindow = BaseWindow & { readonly webContents: WebContents };

/**
 * Frame geometry (DIPs): the margin around the page, the title strip that replaces the native
 * title bar (it holds the window controls), and the page's corner radius, matching Windows 11's
 * 8 px window corners, over a 1 px edge.
 */
export const FRAME = { gap: 4, titleBar: 40, radius: 8, edge: 1 } as const;

/** The window controls reach down to the page and stop on its top edge (as in Chrome), never covering it. */
export const CONTROLS_HEIGHT = FRAME.titleBar - FRAME.edge;

/** Full screen and kiosk have no title strip: the page keeps the plain margin on every side. */
export function hasTitleStrip(
  win: Pick<BaseWindow, "isFullScreen" | "isKiosk">,
): boolean {
  return !win.isFullScreen() && !win.isKiosk();
}

/** Where the page sits inside the window's content area (window-relative DIPs). */
export function getPageBounds(
  win: Pick<BaseWindow, "getContentBounds" | "isFullScreen" | "isKiosk">,
): Rectangle {
  const { width, height } = win.getContentBounds();
  const top = hasTitleStrip(win) ? FRAME.titleBar : FRAME.gap;
  return {
    x: FRAME.gap,
    y: top,
    width: Math.max(0, width - 2 * FRAME.gap),
    height: Math.max(0, height - top - FRAME.gap),
  };
}
