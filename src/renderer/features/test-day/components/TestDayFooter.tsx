import type { ReactNode } from "react";
import { Button } from "@/shared/ui/primitives/button";
import { Kbd } from "@/shared/ui/primitives/kbd";
import { cn } from "@/shared/ui/cn";
import { useKeymap } from "@/lib/keymap/useKeymap";
import { testDay as t } from "../strings";

export interface TestDayAction {
  label: string;
  onPress: () => void;
  /** Tắt nhưng vẫn focus được; lý do nằm trong `status`. */
  disabled?: boolean;
  /** Icon trước nhãn khi tắt (đồng hồ, khóa…) — tín hiệu không phụ thuộc màu. */
  disabledIcon?: ReactNode;
}

export interface TestDayFooterProps {
  /** Câu trạng thái cạnh nút. Chỉ hiển thị — lời đọc đi qua announce() của màn. */
  status: string;
  action: TestDayAction;
  /** Vd. liên kết "Log out" ở TD-02 / TD-03. */
  secondary?: ReactNode;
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
export function TestDayFooter({ status, action, secondary }: TestDayFooterProps) {
  const press = () => {
    if (!action.disabled) action.onPress();
  };

  useKeymap((keymapAction) => {
    if (keymapAction.kind === "primary") press();
  });

  return (
    <footer className="flex shrink-0 flex-wrap items-center justify-end gap-x-8 gap-y-3 border-t border-border px-12 py-4">
      <span className="mr-auto inline-flex items-center gap-2.5 text-base text-muted-foreground">
        <Kbd size="exam">{t.footer.repeatKeys}</Kbd>
        {t.footer.repeat}
      </span>
      {secondary}
      <p className="m-0 text-lg">{status}</p>
      {/* Nhãn 20px đậm: chữ trắng trên brand-500 chỉ ~3.9:1, đạt AA chữ lớn. */}
      <Button
        type="button"
        size="xl"
        aria-disabled={action.disabled || undefined}
        onClick={press}
        className={cn(
          "min-h-15 min-w-50 gap-3.5 rounded-lg text-xl font-bold",
          action.disabled
            ? "cursor-not-allowed border-dashed border-foreground/40 bg-muted text-muted-foreground hover:bg-muted"
            : "pr-3",
        )}
      >
        {action.disabled ? action.disabledIcon : null}
        {action.label}
        {action.disabled ? null : (
          <Kbd size="exam" className="bg-background text-foreground">
            {t.footer.primaryKeys}
          </Kbd>
        )}
      </Button>
    </footer>
  );
}
