import { type ReactNode, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LiveRegion } from "@/shared/a11y/LiveRegion";
import { Toaster } from "@/shared/ui/primitives/sonner";
import { applyA11ySettings } from "@/features/a11y-profile";
import { startReadAloud, useReadableText } from "@/features/a11y-profile";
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
  // While Read aloud is on, every piece of text on every screen (dialogs included) can be focused and so read.
  useReadableText(document.body);
  // Chạy sau effect của <LiveRegion/> (con chạy trước cha) nên vùng aria-live đã có.
  useEffect(() => {
    const stopApply = applyA11ySettings();
    const stopReadAloud = startReadAloud();
    return () => {
      stopApply();
      stopReadAloud();
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <LiveRegion />
      <BlockedResourceNotice />
      {children}
      {/* Floats over the page; after it in the DOM so keyboard focus reaches the page first. */}
      <DemoRecoveryPanel />
      <Toaster />
    </QueryClientProvider>
  );
}
