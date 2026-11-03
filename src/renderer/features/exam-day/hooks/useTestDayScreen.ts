import { useEffect, useId, useRef } from "react";
import { announce } from "@/shared/a11y/announcer";
import { useKeymap } from "@/lib/keymap/useKeymap";
import { useAuthStore } from "@/features/auth";
import { testDay as t } from "../strings";
import type { TestDayCamera, TestDayIdentity } from "../components/TestDayShell";
import { useTestDayState } from "../store/testDayStore";

/**
 * Lời đọc của một màn test-day (spec S-1, S-2, S-3).
 *
 * Focus owns entry speech: the heading describes its additional entry context.
 * Only urgent changed statuses interrupt; Ctrl+5 explicitly repeats context.
 *
 * `entry = null`: màn tự lo lời vào (TD-04 để device check đọc).
 */
export function useTestDayScreen(opts: {
  pageTitle: string;
  entry: string | null;
  status: string;
  repeat?: string;
  /** Lời đổi trạng thái gấp (lỗi) đọc assertive. */
  urgent?: boolean;
}) {
  const { pageTitle, entry, status, repeat, urgent } = opts;
  const entryRef = useRef(entry);
  entryRef.current = entry;
  const lastStatus = useRef<string | null>(null);
  const descriptionId = useId();

  useEffect(() => {
    document.title = pageTitle;
    const h1 = document.querySelector("main h1");
    let description: HTMLElement | undefined;
    if (h1 instanceof HTMLElement) {
      const entry = entryRef.current;
      const title = h1.textContent?.trim() ?? "";
      const context = entry?.startsWith(title) ? entry.slice(title.length).replace(/^[.\s]+/, "") : entry;
      if (context) {
        description = document.createElement("span");
        description.id = descriptionId;
        description.hidden = true;
        description.textContent = context;
        h1.after(description);
        h1.setAttribute("aria-describedby", descriptionId);
      }
      if (!h1.hasAttribute("tabindex")) h1.setAttribute("tabindex", "-1");
      h1.focus({ preventScroll: false });
    }
    return () => { description?.remove(); h1?.removeAttribute("aria-describedby"); };
  }, [pageTitle, descriptionId]);

  useEffect(() => {
    const description = document.getElementById(descriptionId);
    const title = document.querySelector("main h1")?.textContent?.trim() ?? "";
    if (description) description.textContent = entry?.startsWith(title)
      ? entry.slice(title.length).replace(/^[.\s]+/, "") : entry ?? "";
  }, [entry, descriptionId]);

  useEffect(() => {
    if (lastStatus.current === null) {
      lastStatus.current = status; // đã nằm trong câu vào màn
      return;
    }
    if (lastStatus.current === status) return;
    lastStatus.current = status;
    if (urgent) announce(status, { assertive: true });
  }, [status, urgent]);

  useKeymap((action) => {
    if (action.kind === "repeat") announce(repeat ?? status);
  });
}

/** Dải danh tính (từ TD-02): tên + mã SV từ phiên đăng nhập. */
export function useTestDayIdentity(): TestDayIdentity | undefined {
  const user = useAuthStore((s) => s.user);
  return user ? { name: user.fullName, studentId: user.id } : undefined;
}

/** Chip camera (sau TD-04). */
export function useTestDayCamera(): TestDayCamera | undefined {
  const result = useTestDayState((s) => s.context.deviceResult);
  if (!result) return undefined;
  return result.cameraOk
    ? { label: t.identity.cameraOn }
    : { label: t.identity.noCamera, warn: true };
}
