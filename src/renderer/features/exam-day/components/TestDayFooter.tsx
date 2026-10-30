import type { ReactNode } from "react";
import { Button } from "@/shared/ui/primitives/button";
import { Kbd } from "@/shared/ui/primitives/kbd";
import { useKeymap } from "@/lib/keymap/useKeymap";
import { testDay as t } from "../strings";

export interface TestDayAction {
  label: string;
  onPress: () => void;
  /** Tắt nhưng vẫn focus được; lý do nằm trong lời đọc của màn. */
  disabled?: boolean;
  /** Icon trước nhãn khi tắt (đồng hồ, khóa…) — tín hiệu không phụ thuộc màu. */
  disabledIcon?: ReactNode;
  /**
   * id của <form> mà nút này submit (TD-01): nút thành nút submit mặc định của
   * form, nên Enter trong ô mật khẩu cũng gửi. `onPress` vẫn chạy với Ctrl+Enter.
   */
  form?: string;
}

export interface TestDayFooterProps {
  action: TestDayAction;
  /** Vd. nút "Log out" ở TD-02 / TD-03 — đứng SAU nút chính. */
  secondary?: ReactNode;
  /**
   * false khi màn đã tự gắn keymap cho Ctrl+Enter (TD-04: hook device check),
   * để một lần bấm không chạy hai lần.
   */
  shortcut?: boolean;
}

/**
 * Footer style B, quy tắc S-4 "một lần bấm mỗi bước": nút chính CHÍNH LÀ hành
 * động của bước, luôn ở góc phải dưới, chỉ đổi nhãn. Ctrl+Enter (keymap
 * `primary`, BR-19) luôn bấm nút này; khi tắt thì không làm gì.
 *
 * Tắt bằng aria-disabled thay vì `disabled`: nút vẫn trong thứ tự Tab để screen
 * reader đọc được nhãn + trạng thái "unavailable", và không bị mờ 40% (mất tương
 * phản) như `disabled:opacity-40` của Button.
 */
export function TestDayFooter({
  action,
  secondary,
  shortcut = true,
}: TestDayFooterProps) {
  const press = () => {
    if (!action.disabled) action.onPress();
  };

  useKeymap((keymapAction) => {
    if (keymapAction.kind === "primary") press();
  }, shortcut);

  return (
    <footer className="min-h-24 flex shrink-0 flex-wrap items-center justify-end gap-x-2 gap-y-3 border-t border-border px-12 py-4">
      <span className="mr-auto inline-flex items-center gap-[0.625em] text-base text-muted-foreground">
        <Kbd size="exam">{t.footer.repeatKeys}</Kbd>
        {t.footer.repeat}
      </span>
      <Button
        type={action.form ? "submit" : "button"}
        form={action.form}
        size="xl"
        // Kbd (2em) cao hơn dòng chữ: giữ nút cao 3.5em như khi chỉ có chữ.
        className="max-h-[3.5em]"
        aria-disabled={action.disabled || undefined}
        aria-keyshortcuts="Control+Enter"
        onClick={(event) => {
          // Submit của form do form.onSubmit lo; tắt thì chặn luôn submit.
          if (action.form) {
            if (action.disabled) event.preventDefault();
            return;
          }
          press();
        }}
      >
        {action.disabled ? action.disabledIcon : null}
        {action.label}
        {action.disabled ? null : <Kbd size="exam">{t.footer.primaryKeys}</Kbd>}
      </Button>
      {secondary}
    </footer>
  );
}
