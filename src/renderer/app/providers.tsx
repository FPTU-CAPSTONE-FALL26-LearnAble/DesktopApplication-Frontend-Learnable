import { Fragment, type ReactNode, useEffect, useRef } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { announce } from "@/shared/a11y/announcer";
import { LiveRegion } from "@/shared/a11y/LiveRegion";
import { SkipLink } from "@/shared/a11y/SkipLink";
import { setLocale } from "@/shared/strings/catalog";
import { vi } from "@/shared/strings/vi";
import { Toaster } from "@/shared/ui/primitives/sonner";
import { cues } from "@/lib/audio/cues";
import { startLanguageShortcut } from "@/lib/i18n/languageShortcut";
import { localeStore, useLocale } from "@/lib/i18n/localeStore";
import { applyA11ySettings, explainMissingVietnameseVoice, startActionSounds, startReadAloud, startReadAloudShortcut, TwoVoicesNotice } from "@/features/a11y-profile";
import { watchExamUnderway } from "@/features/exam-day";
import { DemoRecoveryPanel } from "./DemoRecoveryPanel";
import { BlockedResourceNotice } from "./BlockedResourceNotice";

/**
 * Kênh nói duy nhất là aria-live (NVDA đọc). Theo cảnh báo §8.2: KHÔNG chồng
 * Web Speech API lên aria-live — nếu sau này cần phục vụ sinh viên không chạy
 * NVDA, đó là kênh riêng sau cờ chế độ đặt từ main process, không bao giờ cả hai.
 * Kênh riêng đó là "Read aloud" trong nút Accessibility (lib/a11y): mặc định tắt,
 * SV tự bật khi không chạy screen reader.
 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
    },
  },
});

export function Providers({ children }: { children: ReactNode }) {
  // Chạy sau effect của <LiveRegion/> (con chạy trước cha) nên vùng aria-live đã có.
  useEffect(() => {
    const stopApply = applyA11ySettings();
    const stopReadAloud = startReadAloud();
    const stopShortcut = startReadAloudShortcut();
    const stopSounds = startActionSounds();
    const stopLanguageShortcut = startLanguageShortcut();
    const stopLock = watchExamUnderway((underway) => localeStore.getState().setLocked(underway));
    return () => {
      stopLock();
      stopLanguageShortcut();
      stopSounds();
      stopApply();
      stopReadAloud();
      stopShortcut();
    };
  }, []);

  // The chosen language, put in place before anything below renders, so its first render is already in it.
  const locale = useLocale((state) => state.locale);
  setLocale(locale);

  // Say the new language once the screens are in it. Each screen also says its own name again as it opens.
  const shown = useRef(locale);
  useEffect(() => {
    if (shown.current === locale) return;
    shown.current = locale;
    announce(vi.app.language.changed);
    cues.play("ready");
    explainMissingVietnameseVoice(locale);
  }, [locale]);

  // Everything below is rendered again from scratch when the language changes, so every word is in the new one.
  // The live region stays, so the confirmation above lands in a region screen readers already watch. The change is
  // refused while the exam is under way (localeStore), so the exam player is never rendered again this way.
  return (
    <QueryClientProvider client={queryClient}>
      {/* Siblings: each needs its own key, or React treats the two as one. */}
      <SkipLink key={`skip-${locale}`} />
      <LiveRegion />
      <Fragment key={`screens-${locale}`}>
        <BlockedResourceNotice />
        <TwoVoicesNotice />
        {children}
        {/* Floats over the page; after it in the DOM so keyboard focus reaches the page first. */}
        <DemoRecoveryPanel />
      </Fragment>
      <Toaster />
    </QueryClientProvider>
  );
}
