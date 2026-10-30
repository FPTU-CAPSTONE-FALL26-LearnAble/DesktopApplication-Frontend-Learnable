import { type ReactNode, useEffect } from "react";
import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LiveRegion } from "@/shared/a11y/LiveRegion";
import { Toaster, toast } from "@/shared/ui/primitives/sonner";
import { vi } from "@/shared/strings/vi";
import { ApiFailure } from "@/api/client";
import { applyA11ySettings } from "@/features/a11y-profile";
import { startReadAloud } from "@/features/a11y-profile";

/**
 * Kênh nói duy nhất là aria-live (NVDA đọc). Theo cảnh báo §8.2: KHÔNG chồng
 * Web Speech API lên aria-live — nếu sau này cần phục vụ sinh viên không chạy
 * NVDA, đó là kênh riêng sau cờ chế độ đặt từ main process, không bao giờ cả hai.
 * Kênh riêng đó là "Read aloud" trong nút Accessibility (lib/a11y): mặc định tắt,
 * SV tự bật khi không chạy screen reader.
 */
export function describeError(error: unknown): string {
  if (error instanceof ApiFailure) {
    switch (error.detail.kind) {
      case "network":
        return vi.errors.network;
      case "unauthorized":
        return vi.errors.unauthorized;
      case "not_found":
        return vi.errors.notFound;
      case "server":
        return vi.errors.server;
      case "parse":
        return vi.errors.unknown;
    }
  }
  return vi.errors.unknown;
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error) => {
      toast.error(vi.common.error, { description: describeError(error) });
    },
  }),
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
    return () => {
      stopApply();
      stopReadAloud();
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <LiveRegion />
      {children}
      <Toaster />
    </QueryClientProvider>
  );
}
