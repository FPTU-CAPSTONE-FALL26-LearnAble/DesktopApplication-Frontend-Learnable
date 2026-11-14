import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { createJSONStorage, persist } from "zustand/middleware";

/**
 * Cỡ chữ theo % — nhân vào thang text-* qua biến CSS --text-scale (styles/index.css).
 * Không đổi font-size của <html>: làm vậy thì mọi khoảng cách rem cũng phình theo
 * và bố cục tràn khung. Zoom phóng cả trang qua --page-zoom.
 */
import { DEFAULT_A11Y_SETTINGS, type A11ySettings } from "@shared/domain/accessibility";
export { TEXT_SCALES, ZOOM_LEVELS } from "@shared/domain/accessibility";
export type { TextScale, ZoomLevel, A11ySettings } from "@shared/domain/accessibility";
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
      version: 2,
      // Version 1: existing students start with external screen-reader speech; a later explicit opt-in is kept.
      // Version 2: speech rate and zoom were added with their defaults.
      migrate: (saved, version) => ({
        ...DEFAULT_A11Y_SETTINGS,
        ...(saved as Partial<A11ySettings>),
        ...(version < 1 ? { readAloud: false } : {}),
      }),
      storage: createJSONStorage(() => localStorage),
      partialize: ({ textScale, readAloud, dark, speechRate, zoom }) => ({ textScale, readAloud, dark, speechRate, zoom }),
    },
  ),
);

export function useA11ySettings<T>(select: (s: A11ySettingsStore) => T): T {
  return useStore(a11ySettingsStore, select);
}

/** Áp cỡ chữ, zoom + giao diện tối lên <html>; gọi một lần khi khởi động. */
export function applyA11ySettings(): () => void {
  const apply = ({ textScale, dark, zoom }: A11ySettings) => {
    const root = document.documentElement;
    if (textScale === 100) root.style.removeProperty("--text-scale");
    else root.style.setProperty("--text-scale", String(textScale / 100));
    if (zoom === 100) root.style.removeProperty("--page-zoom");
    else root.style.setProperty("--page-zoom", String(zoom / 100));
    root.classList.toggle("dark", dark);
  };
  apply(a11ySettingsStore.getState());
  return a11ySettingsStore.subscribe(apply);
}
