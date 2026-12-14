import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { createJSONStorage, persist } from "zustand/middleware";

/**
 * Cỡ chữ theo % — nhân vào thang text-* qua biến CSS --text-scale (styles/index.css).
 * Không đổi font-size của <html>: làm vậy thì mọi khoảng cách rem cũng phình theo
 * và bố cục tràn khung. Zoom phóng cả trang qua --page-zoom.
 */
import { DEFAULT_A11Y_SETTINGS, type A11ySettings, type ContrastTheme } from "@shared/domain/accessibility";
import { applyContrastTheme, toContrastTheme } from "@/shared/a11y/contrastTheme";
export { TEXT_SCALES, ZOOM_LEVELS } from "@shared/domain/accessibility";
export type { TextScale, ZoomLevel, A11ySettings, ContrastTheme } from "@shared/domain/accessibility";

/** Where the exam player kept its own contrast choice before it became the app's theme. */
const LEGACY_PLAYER_VIEW = "learnable.examPlayerView";

/**
 * The theme a version 2 copy stands for: the exam player's last contrast choice when one was made (it showed on top
 * of everything during an exam), otherwise the old Dark switch.
 */
function themeFromVersion2(saved: { dark?: unknown }): ContrastTheme {
  try {
    const view = JSON.parse(localStorage.getItem(LEGACY_PLAYER_VIEW) ?? "null") as { contrast?: unknown } | null;
    const theme = toContrastTheme(view?.contrast);
    if (theme !== "default") return theme;
  } catch { /* An unreadable copy counts as no player choice. */ }
  return saved.dark === true ? "dark" : "default";
}
interface A11ySettingsStore extends A11ySettings {
  set: (patch: Partial<A11ySettings>) => void;
}

export const a11ySettingsStore = createStore<A11ySettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_A11Y_SETTINGS,
      set: (patch) => set(patch),
    }),
    {
      name: "learnable.a11y",
      version: 3,
      // Version 1: existing students start with external screen-reader speech; a later explicit opt-in is kept.
      // Version 2: speech rate and zoom were added with their defaults.
      // Version 3: the Dark switch and the exam player's own contrast became one colour theme.
      migrate: (saved, version) => {
        const { dark, ...rest } = (saved ?? {}) as Partial<A11ySettings> & { dark?: unknown };
        return {
          ...DEFAULT_A11Y_SETTINGS,
          ...rest,
          ...(version < 1 ? { readAloud: false } : {}),
          theme: version < 3 ? themeFromVersion2({ dark }) : toContrastTheme(rest.theme),
        };
      },
      storage: createJSONStorage(() => localStorage),
      partialize: ({ textScale, readAloud, theme, speechRate, zoom }) => ({ textScale, readAloud, theme, speechRate, zoom }),
    },
  ),
);

export function useA11ySettings<T>(select: (s: A11ySettingsStore) => T): T {
  return useStore(a11ySettingsStore, select);
}

/** Áp cỡ chữ, zoom + màu giao diện lên <html>; gọi một lần khi khởi động. */
export function applyA11ySettings(): () => void {
  const apply = ({ textScale, theme, zoom }: A11ySettings) => {
    const root = document.documentElement;
    if (textScale === 100) root.style.removeProperty("--text-scale");
    else root.style.setProperty("--text-scale", String(textScale / 100));
    if (zoom === 100) root.style.removeProperty("--page-zoom");
    else root.style.setProperty("--page-zoom", String(zoom / 100));
    applyContrastTheme(theme, root);
  };
  apply(a11ySettingsStore.getState());
  return a11ySettingsStore.subscribe(apply);
}
