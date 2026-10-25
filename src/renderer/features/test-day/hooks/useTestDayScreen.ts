import { useEffect, useRef } from "react";
import { announce } from "@/shared/a11y/announcer";
import { useKeymap } from "@/lib/keymap/useKeymap";
import { useAuthStore } from "@/features/auth/store/authStore";
import { testDay as t } from "../strings";
import type { TestDayCamera, TestDayIdentity } from "../components/TestDayShell";
import { useTestDayState } from "../store/testDayStore";

/**
 * Lời đọc của một màn test-day (spec S-1, S-2, S-3).
 *
 * announce() chỉ có MỘT kênh và lời sau ghi đè lời trước trong cùng frame, nên
 * khi vào màn đọc MỘT câu gộp (`entry`: tiêu đề + hướng dẫn + trạng thái), sau đó
 * chỉ đọc `status` khi nó đổi. Ctrl+5 đọc lại `repeat ?? status`. Focus vào <h1>
 * (không vào nút chính — Enter lạc tay không nhảy bước).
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
  const lastStatus = useRef<string | null>(null);

  useEffect(() => {
    document.title = pageTitle;
    const h1 = document.querySelector("main h1");
    if (h1 instanceof HTMLElement) {
      if (!h1.hasAttribute("tabindex")) h1.setAttribute("tabindex", "-1");
      h1.focus({ preventScroll: false });
    }
    if (entryRef.current) announce(entryRef.current);
  }, [pageTitle]);

  useEffect(() => {
    if (lastStatus.current === null) {
      lastStatus.current = status; // đã nằm trong câu vào màn
      return;
    }
    if (lastStatus.current === status) return;
    lastStatus.current = status;
    announce(status, { assertive: urgent });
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
