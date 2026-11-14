import { useEffect, useRef, useState, type FormEvent } from "react";
import type { RouteObject } from "react-router";
import { ArrowLeft, ArrowRight, ChevronDown, ChevronUp } from "lucide-react";
import { router } from "@/app/router";
import { TEST_DAY_PATHS } from "@/features/exam-day";
import { cn } from "@/shared/ui/cn";

/**
 * Thanh điều hướng CHỈ DÙNG KHI DEV (lùi / tiến / omnibox) để nhảy giữa các màn
 * khi debug — cửa sổ Electron không có thanh địa chỉ. Nạp động từ main.tsx sau
 * cờ import.meta.env.DEV nên không lọt vào bản đóng gói phòng thi.
 *
 * Phím: Alt+← / Alt+→ lùi / tiến, Alt+D vào omnibox. Keymap thi chỉ dùng Ctrl
 * (BR-19) nên không đụng nhau.
 */

const COLLAPSED_KEY = "learnable.devNav.collapsed";

/** Phần của data router mà thanh dùng — inject được để test. */
export type DevNavRouter = Pick<
  typeof router,
  "state" | "subscribe" | "navigate" | "routes"
>;

function currentPath(nav: DevNavRouter) {
  const { pathname, search } = nav.state.location;
  return pathname + search;
}

function historyIndex(): number {
  const state = window.history.state as { idx?: number } | null;
  return state?.idx ?? 0;
}

function routePaths(routes: RouteObject[], parent = ""): string[] {
  return routes.flatMap((route) => {
    const path = route.path
      ? `${parent}/${route.path}`.replace(/\/+/g, "/")
      : parent;
    const own = route.path ? [path] : [];
    return [...own, ...routePaths(route.children ?? [], path)];
  });
}

/** Nhận "/cho-thi", "cho-thi", "#/cho-thi" hoặc cả URL dán từ chỗ khác. */
function toRoutePath(input: string) {
  const raw = input.trim();
  const afterHash = raw.includes("#") ? raw.slice(raw.indexOf("#") + 1) : raw;
  return afterHash.startsWith("/") ? afterHash : `/${afterHash}`;
}

function readCollapsed() {
  try {
    return window.localStorage.getItem(COLLAPSED_KEY) === "true";
  } catch {
    return false;
  }
}

export function DevNavBar({ nav = router }: { nav?: DevNavRouter }) {
  const [location, setLocation] = useState(() => currentPath(nav));
  const [draft, setDraft] = useState(() => currentPath(nav));
  const [index, setIndex] = useState(historyIndex);
  const [maxIndex, setMaxIndex] = useState(historyIndex);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const inputRef = useRef<HTMLInputElement>(null);
  const editing = useRef(false);
  const paths = routePaths(nav.routes);

  useEffect(
    () =>
      nav.subscribe((state) => {
        const next = state.location.pathname + state.location.search;
        const idx = historyIndex();
        setLocation(next);
        if (!editing.current) setDraft(next);
        setIndex(idx);
        // PUSH xóa nhánh "tiến"; POP / REPLACE giữ nguyên.
        setMaxIndex((max) =>
          state.historyAction === "PUSH" ? idx : Math.max(max, idx),
        );
      }),
    [nav],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowLeft") void nav.navigate(-1);
      else if (event.key === "ArrowRight") void nav.navigate(1);
      else if (event.key.toLowerCase() === "d") {
        setCollapsed(false);
        requestAnimationFrame(() => inputRef.current?.select());
      } else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [nav]);

  useEffect(() => {
    try {
      window.localStorage.setItem(COLLAPSED_KEY, String(collapsed));
    } catch {
      // Không có storage thì chỉ không nhớ trạng thái thu gọn.
    }
  }, [collapsed]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const target = toRoutePath(draft);
    if (target !== location) void nav.navigate(target);
    inputRef.current?.blur();
  };

  const buttonClass =
    "inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-40";

  if (collapsed) {
    return (
      <button
        type="button"
        aria-label="Show dev navigation"
        title="Show dev navigation (Alt+D)"
        onClick={() => setCollapsed(false)}
        className={`fixed top-1 left-1/2 z-[2147483000] -translate-x-1/2 border border-dashed border-border bg-background/90 shadow ${buttonClass}`}
      >
        <ChevronDown aria-hidden className="size-4" />
      </button>
    );
  }

  return (
    <aside
      aria-label="Dev navigation"
      className="fixed top-2 left-1/2 z-[2147483000] flex -translate-x-1/2 items-center gap-1 rounded-full border border-dashed border-border bg-background/95 p-1 text-sm text-foreground shadow-lg backdrop-blur"
    >
      <button
        type="button"
        aria-label="Back"
        title="Back (Alt+←)"
        disabled={index <= 0}
        onClick={() => void nav.navigate(-1)}
        className={buttonClass}
      >
        <ArrowLeft aria-hidden className="size-4" />
      </button>
      <button
        type="button"
        aria-label="Forward"
        title="Forward (Alt+→)"
        disabled={index >= maxIndex}
        onClick={() => void nav.navigate(1)}
        className={buttonClass}
      >
        <ArrowRight aria-hidden className="size-4" />
      </button>
      <form onSubmit={submit} className="flex">
        <input
          ref={inputRef}
          aria-label="Route"
          list="dev-nav-routes"
          spellCheck={false}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onFocus={(event) => {
            editing.current = true;
            event.target.select();
          }}
          onBlur={() => {
            editing.current = false;
            setDraft(location);
          }}
          onKeyDown={(event) => {
            // Không để Ctrl+Enter… của keymap thi chạy khi đang gõ route.
            event.nativeEvent.stopPropagation();
            if (event.key === "Escape") event.currentTarget.blur();
          }}
          className="h-8 w-72 rounded-full bg-muted px-3 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <datalist id="dev-nav-routes">
          {paths.map((path) => (
            <option key={path} value={path} />
          ))}
        </datalist>
      </form>
      <button
        type="button"
        aria-label="Hide dev navigation"
        title="Hide"
        onClick={() => setCollapsed(true)}
        className={buttonClass}
      >
        <ChevronUp aria-hidden className="size-4" />
      </button>
      {import.meta.env.DEV && import.meta.env.VITE_USE_MSW !== "false"
        && (location === TEST_DAY_PATHS.start || location === TEST_DAY_PATHS.devices) ? (
          <button type="button" className={cn(buttonClass, "w-auto px-3")}
            onClick={() => { void import("@/mocks/testDay").then((mock) => mock.openAvailableMockExams()); }}>
            Simulate lecturer opening
          </button>
        ) : null}
      {import.meta.env.DEV && import.meta.env.VITE_USE_MSW !== "false" && location === TEST_DAY_PATHS.waitCheckIn ? (
          <button type="button" className={cn(buttonClass, "w-auto px-3")}
            onClick={() => { void import("@/mocks/testDay").then((mock) => mock.reverseAllMockAbsences()); }}>
            Simulate lecturer reversing absence
          </button>
        ) : null}
    </aside>
  );
}
