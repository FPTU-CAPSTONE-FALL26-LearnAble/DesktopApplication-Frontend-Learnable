import { useStore } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { createStore } from "zustand/vanilla";
import type { Locale } from "@/shared/strings/catalog";

export type { Locale };

interface LocaleStore {
  /** The language the student chose: English until they choose Tiếng Việt. Kept on this computer. */
  locale: Locale;
  /**
   * True from starting the exam until it ends. Changing the language renders every screen again from scratch, which
   * would drop the exam player's answers in progress, timers, camera and gesture input, so it is refused meanwhile.
   * Not kept: the app sets it again from the exam's own state.
   */
  locked: boolean;
  /** Switches to `locale`. False, and nothing changes, while the language is locked. */
  choose: (locale: Locale) => boolean;
  setLocked: (locked: boolean) => void;
}

const isLocale = (value: unknown): value is Locale => value === "en" || value === "vi";

/** Same key as the web app, so the two read alike. */
export const LOCALE_STORAGE_KEY = "learnable.locale";

export const localeStore = createStore<LocaleStore>()(
  persist(
    (set, get) => ({
      locale: "en",
      locked: false,
      choose: (locale) => {
        if (get().locked) return false;
        if (get().locale !== locale) set({ locale });
        return true;
      },
      setLocked: (locked) => { if (get().locked !== locked) set({ locked }); },
    }),
    {
      name: LOCALE_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ locale: state.locale }),
      // A copy this version cannot read counts as no choice.
      merge: (saved, current) => {
        const locale = (saved as { locale?: unknown } | undefined)?.locale;
        return isLocale(locale) ? { ...current, locale } : current;
      },
    },
  ),
);

export function useLocale<T>(selector: (state: LocaleStore) => T): T {
  return useStore(localeStore, selector);
}

/** The other language: what Alt+L switches to. */
export const otherLocale = (locale: Locale): Locale => (locale === "en" ? "vi" : "en");
