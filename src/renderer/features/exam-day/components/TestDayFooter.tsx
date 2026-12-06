import type { ReactNode } from "react";
import { Button } from "@/shared/ui/primitives/button";
import { Kbd } from "@/shared/ui/primitives/kbd";
import { useKeymap } from "@/lib/keymap/useKeymap";
import { A11ySettingsButton } from "@/features/a11y-profile";
import { testDay as t } from "@/strings";

export interface TestDayAction {
  label: string;
  onPress: () => void;
  /** Disable until the step is available; the screen explains why. */
  disabled?: boolean;
  /** Icon trước nhãn khi tắt (đồng hồ, khóa…) — tín hiệu không phụ thuộc màu. */
  disabledIcon?: ReactNode;
  /**
   * id của <form> mà nút này submit (TD-01): nút thành nút submit mặc định của
   * form, nên Enter trong ô mật khẩu cũng gửi. `onPress` vẫn chạy với Ctrl+Enter.
   */
  form?: string;
  /**
   * Another shortcut for this button (TD-04 speakers: "Yes, I hear it", Ctrl+1).
   * The screen's own keymap handles it; the footer only labels the button.
   */
  shortcut?: { keys: string; aria: string };
}

export interface TestDayFooterProps {
  action: TestDayAction;
  /** Vd. nút "Log out" ở TD-02 / TD-03 — đứng SAU nút chính. */
  secondary?: ReactNode;
  /** Đứng TRƯỚC nút chính, vd. đếm ngược + "Stop timer" ở TD-04. */
  leading?: ReactNode;
  /**
   * false khi màn đã tự gắn keymap cho Ctrl+Enter (TD-04: hook device check),
   * để một lần bấm không chạy hai lần.
   */
  shortcut?: boolean;
  /** Native disabled state while the current screen is doing async work. */
  loading?: boolean;
}

/**
 * Footer style B, quy tắc S-4 "một lần bấm mỗi bước": nút chính CHÍNH LÀ hành
 * động của bước, luôn ở góc phải dưới, chỉ đổi nhãn. Ctrl+Enter (keymap
 * `primary`, BR-19) luôn bấm nút này; khi tắt thì không làm gì.
 *
 * Waiting and loading both use native disabled state and suppress shortcuts.
 */
export function TestDayFooter({
  action,
  secondary,
  leading,
  shortcut = true,
  loading = false,
}: TestDayFooterProps) {
  const unavailable = Boolean(action.disabled || loading);
  const press = () => {
    if (!unavailable) action.onPress();
  };

  useKeymap((keymapAction) => {
    if (keymapAction.kind === "primary") press();
  }, shortcut);

  return (
    <footer aria-label={t.footer.label} className="min-h-24 flex shrink-0 flex-wrap items-center justify-end gap-x-2 gap-y-3 border-t border-border px-12 py-4">
      <span data-readable className="mr-auto inline-flex items-center gap-[0.625em] text-base text-muted-foreground">
        <Kbd size="exam" aria-hidden>{t.footer.repeatKeys}</Kbd>
        <span aria-hidden>{t.footer.repeat}</span>
        {/* Spoken as a sentence, not "Ctrl + 5 Repeat". */}
        <span className="sr-only">{t.footer.repeatSpoken}</span>
      </span>
      {leading}
      <A11ySettingsButton />
      <Button
        type={action.form ? "submit" : "button"}
        form={action.form}
        size="xl"
        // Kbd (2em) cao hơn dòng chữ: giữ nút cao 3.5em như khi chỉ có chữ.
        className="max-h-[3.5em]"
        disabled={unavailable}
        aria-disabled={unavailable || undefined}
        aria-busy={loading || undefined}
        aria-keyshortcuts={action.shortcut?.aria ?? "Control+Enter"}
        onClick={(event) => {
          // Submit của form do form.onSubmit lo; tắt thì chặn luôn submit.
          if (action.form) {
            if (unavailable) event.preventDefault();
            return;
          }
          press();
        }}
      >
        {unavailable ? action.disabledIcon : null}
        {action.label}
        {/* Shown, not part of the name: aria-keyshortcuts says the shortcut. */}
        {/* Darkens the button's own fill rather than lightening it: the shared chip's light tint left white text at
            3.8:1 on the brand button (WCAG 1.4.3 needs 4.5). */}
        {unavailable ? null : (
          <Kbd size="exam" aria-hidden className="in-data-[slot=button]:bg-black/20">
            {action.shortcut?.keys ?? t.footer.primaryKeys}
          </Kbd>
        )}
      </Button>
      {secondary}
    </footer>
  );
}
