import { useEffect, useRef } from "react";
import { useHeadingContext, type HeadingParts } from "@/lib/accessibility/useHeadingContext";
import { announce } from "@/shared/a11y/announcer";
import { useKeymap } from "@/lib/keymap/useKeymap";
import { useAuthStore } from "@/features/auth";
import { testDay as t } from "@/strings";
import type { TestDayCamera, TestDayIdentity } from "../components/TestDayShell";
import { useTestDayState } from "../store/testDayStore";
import { REPEAT_HINT_ID } from "../components/TestDayFooter";

/**
 * Lời đọc của một màn test-day (spec S-1, S-2, S-3).
 *
 * Focus owns entry speech: the heading describes its additional entry context.
 * Only urgent changed statuses interrupt; Ctrl+5 explicitly repeats context. A screen whose heading and message
 * change in place (Start exam) opts into `announceChanges` so ordinary changes are said politely.
 *
 * `entry`: what the heading says after its title, in order, preferably the ids of text already on the screen (see
 * `HeadingPart`). `entry = null`: màn tự lo lời vào (TD-04 để device check đọc).
 */
export function useTestDayScreen(opts: {
  pageTitle: string;
  entry: HeadingParts | null;
  status: string;
  /** What counts as a change worth announcing; defaults to the spoken status itself. */
  announceWhenChanged?: string;
  repeat?: string;
  /** Lời đổi trạng thái gấp (lỗi) đọc assertive. */
  urgent?: boolean;
  /**
   * Also announce, politely, a changed status that is not urgent. Off by default: screens whose ordinary waiting
   * must stay quiet (WaitCheckIn) leave it off.
   */
  announceChanges?: boolean;
}) {
  const { pageTitle, entry, status, announceWhenChanged = status, repeat, urgent, announceChanges = false } = opts;
  const lastStatus = useRef<string | null>(null);

  useEffect(() => {
    document.title = pageTitle;
  }, [pageTitle]);
  // Every screen ends its entry with the footer's "Press Ctrl + 5 to hear this screen again."
  useHeadingContext(entry && [...entry, { id: REPEAT_HINT_ID }], pageTitle);

  useEffect(() => {
    if (lastStatus.current === null) {
      lastStatus.current = announceWhenChanged; // đã nằm trong câu vào màn
      return;
    }
    if (lastStatus.current === announceWhenChanged) return;
    lastStatus.current = announceWhenChanged;
    if (urgent) announce(status, { assertive: true });
    else if (announceChanges) announce(status);
  }, [status, announceWhenChanged, urgent, announceChanges]);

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
