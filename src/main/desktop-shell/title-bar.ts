import { WebContentsView } from "electron";

/** The app icon (the tile with its rim), drawn at 18 px in the title strip. Source: brand/app-icon-v2 (build_icon.py), with the
 * rim thickened and the mark enlarged so it holds up at this size. */
const MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="18" height="18" aria-hidden="true"><rect x="7" y="7" width="242" height="242" rx="56" fill="#FFFFFF" stroke="#D5DAE3" stroke-width="14"/><defs><clipPath id="p"><circle cx="132.6" cy="139.8" r="82.2"/></clipPath></defs><path fill="#2C539A" d="M69.6 33.2H93.3A28.5 28.5 0 0 1 121.8 61.8V113.4A8.4 8.4 0 0 1 113.4 121.8H49.4A8.4 8.4 0 0 1 41.0 113.4V61.8A28.5 28.5 0 0 1 69.6 33.2Z"/><path fill="#2C539A" d="M49.4 134.1H113.4A8.4 8.4 0 0 1 121.8 142.5V214.3A8.4 8.4 0 0 1 113.4 222.7H69.6A28.5 28.5 0 0 1 41.0 194.2V142.5A8.4 8.4 0 0 1 49.4 134.1Z"/><path fill="#FC5718" clip-path="url(#p)" d="M142.5 134.1H206.5A8.4 8.4 0 0 1 214.9 142.5V214.3A8.4 8.4 0 0 1 206.5 222.7H142.5A8.4 8.4 0 0 1 134.1 214.3V142.5A8.4 8.4 0 0 1 142.5 134.1Z"/></svg>`;

/**
 * Static markup: no script, nothing to fetch. The whole strip drags the window; the native
 * window controls (titleBarOverlay) sit on top of its right end. It is hidden from assistive
 * technology: the window title (setTitle) is what screen readers announce.
 */
const HTML = `<!doctype html><html lang="en" aria-hidden="true"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
html,body{margin:0;height:100%;overflow:hidden;user-select:none;cursor:default}
body{display:flex;align-items:center;gap:8px;padding:0 0 0 14px;-webkit-app-region:drag;
font:12px/16px "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif}
svg{flex:none;display:block}
#title{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-right:150px}
</style></head><body>${MARK}<span id="title"></span></body></html>`;

export const TITLE_BAR_URL = `data:text/html;charset=utf-8,${encodeURIComponent(HTML)}`;

/** A CSS string literal for `content:` (the title is page-controlled text). */
export function cssString(value: string): string {
  return `"${value.replace(/[\\"]/g, ch => `\\${ch}`).replace(/[\r\n\f]/g, " ")}"`;
}

export function titleBarCss(text: string, title: string): string {
  return `body{color:${text}}#title::before{content:${cssString(title)}}`;
}

export interface TitleBar {
  view: WebContentsView;
  update(next: { text?: string; title?: string }): void;
  close(): void;
}

/**
 * The strip across the top of the window that replaces the native title bar. It runs no
 * JavaScript and cannot navigate; text colour and title arrive as injected CSS. Clicking it
 * never keeps keyboard focus: focus returns to the page.
 */
export function createTitleBar(initial: { text: string; title: string }, focusPage: () => void): TitleBar {
  const view = new WebContentsView({
    webPreferences: {
      javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true,
      devTools: false, spellcheck: false, partition: "title-bar",
    },
  });
  // Transparent: the window background (the frame colour) shows through, so strip and frame never disagree.
  view.setBackgroundColor("#00000000");
  const contents = view.webContents;
  contents.on("will-navigate", event => event.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  contents.on("focus", focusPage);
  let state = { ...initial };
  let applied: string | null = null;
  let ready = false;
  // One update at a time, so exactly one injected stylesheet is ever live.
  let queue: Promise<void> = Promise.resolve();
  const apply = () => {
    queue = queue.then(async () => {
      if (!ready || contents.isDestroyed()) return;
      const previous = applied;
      applied = await contents.insertCSS(titleBarCss(state.text, state.title));
      if (previous) await contents.removeInsertedCSS(previous);
    }).catch(() => {});
  };
  contents.once("did-finish-load", () => { ready = true; apply(); });
  void contents.loadURL(TITLE_BAR_URL).catch(() => {});
  return {
    view,
    update(next) {
      state = { text: next.text ?? state.text, title: next.title ?? state.title };
      apply();
    },
    close() { if (!contents.isDestroyed()) contents.close(); },
  };
}
