/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { vi } from "@/shared/strings/vi";

/**
 * Node focus được ĐẦU TIÊN của mọi trang. Ẩn cho tới khi nhận focus.
 * Đích là <main id="main"> — mọi layout phải có.
 */
export function SkipLink() {
  return (
    <a
      href="#main"
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:block focus:bg-primary focus:text-primary-foreground focus:px-4 focus:py-3 focus:rounded-md"
    >
      {vi.app.skipToMain}
    </a>
  );
}
