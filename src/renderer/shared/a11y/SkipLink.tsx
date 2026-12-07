/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { vi } from "@/shared/strings/vi";

/**
 * Node focus được ĐẦU TIÊN của mọi trang. Ẩn cho tới khi nhận focus.
 * Đích là <main id="main"> — mọi layout phải có.
 *
 * Focus lands on the page's <h1> inside main, not on <main> itself: a focused landmark makes NVDA read everything
 * in it, then read it again as browse mode moves on (AtomicA11y: "Do not focus the <main> element itself").
 * Only a main without an <h1> takes focus itself. The same heading is where useRouteAnnouncer puts focus.
 *
 * Dùng onClick + preventDefault để không ghi đè URL hash khi app chạy dưới HashRouter (Electron).
 */
export function SkipLink() {
  return (
    <a
      href="#main"
      onClick={(event) => {
        const main = document.getElementById("main");
        if (!main) return;
        event.preventDefault();
        const target = main.querySelector<HTMLElement>("h1") ?? main;
        if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
        target.focus();
        target.scrollIntoView?.();
      }}
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:block focus:bg-primary focus:text-primary-foreground focus:px-4 focus:py-3 focus:rounded-md"
    >
      {vi.app.skipToMain}
    </a>
  );
}
