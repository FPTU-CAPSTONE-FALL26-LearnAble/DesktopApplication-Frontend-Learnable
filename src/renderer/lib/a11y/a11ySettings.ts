import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { createJSONStorage, persist } from "zustand/middleware";

/**
 * Cỡ chữ theo % — nhân vào thang text-* qua biến CSS --text-scale (styles/index.css).
 * Không đổi font-size của <html>: làm vậy thì mọi khoảng cách rem cũng phình theo
 * và bố cục tràn khung.
 */
export const TEXT_SCALES = [100, 125, 150, 200] as const;
export type TextScale = (typeof TEXT_SCALES)[number];

export interface A11ySettings {
  textScale: TextScale;
  /**
   * Đọc to các thông báo bằng giọng máy (Web Speech). Mặc định TẮT: người dùng
   * NVDA/Narrator đã nghe qua aria-live, bật thêm sẽ nghe mỗi câu hai lần.
   */
  readAloud: boolean;
  dark: boolean;
}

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
