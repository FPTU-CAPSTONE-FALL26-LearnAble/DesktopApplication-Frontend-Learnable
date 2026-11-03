import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { createJSONStorage, persist } from "zustand/middleware";

/**
 * Cỡ chữ theo % — nhân vào thang text-* qua biến CSS --text-scale (styles/index.css).
 * Không đổi font-size của <html>: làm vậy thì mọi khoảng cách rem cũng phình theo
 * và bố cục tràn khung.
 */
import { type A11ySettings } from "@shared/domain/accessibility";
export { TEXT_SCALES } from "@shared/domain/accessibility";
export type { TextScale, A11ySettings } from "@shared/domain/accessibility";
interface A11ySettingsStore extends A11ySettings {
  set: (patch: Partial<A11ySettings>) => void;
}

export const a11ySettingsStore = createStore<A11ySettingsStore>()(
  persist(
    (set) => ({
      textScale: 100,
      readAloud: false,
      dark: false,
      set: (patch) => set(patch),
    }),
    {
      name: "learnable.a11y",
      version: 1,
      // Existing students start with external screen-reader speech. A later
      // explicit opt-in is retained by this version of the persisted settings.
      migrate: (saved) => ({ ...(saved as A11ySettings), readAloud: false }),
      storage: createJSONStorage(() => localStorage),
      partialize: ({ textScale, readAloud, dark }) => ({ textScale, readAloud, dark }),
    },
  ),
);

export function useA11ySettings<T>(select: (s: A11ySettingsStore) => T): T {
  return useStore(a11ySettingsStore, select);
}

/** Áp cỡ chữ + giao diện tối lên <html>; gọi một lần khi khởi động. */
export function applyA11ySettings(): () => void {
  const apply = ({ textScale, dark }: A11ySettings) => {
    const root = document.documentElement;
    if (textScale === 100) root.style.removeProperty("--text-scale");
    else root.style.setProperty("--text-scale", String(textScale / 100));
    root.classList.toggle("dark", dark);
  };
  apply(a11ySettingsStore.getState());
  return a11ySettingsStore.subscribe(apply);
}
