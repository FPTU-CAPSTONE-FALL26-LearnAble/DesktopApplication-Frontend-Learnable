import { createContext, useContext } from "react";
import { Button, Kbd } from "@/shared/ui/primitives";

/**
 * true khi device check nằm trong khung test-day (TD-04): nút chính (và các nút
 * trả lời / hẹn giờ) đã ở footer (quy tắc S-4 "một nút chính, không đổi chỗ")
 * nên các nút đó trong nội dung ẩn đi.
 */
export const EmbeddedContext = createContext(false);

/** Nút chính của màn (Ctrl+Enter) — size `xl` của codebase, chip phím trên nền primary. */

export function ActionBar({
  onClick,
  label,
  keys = "Ctrl + Enter",
  shortcut = "Control+Enter",
  disabled,
}: {
  onClick: () => void;
  label: string;
  keys?: string;
  shortcut?: string;
  disabled?: boolean;
}) {
  const hidden = useContext(EmbeddedContext);
  if (hidden) return null;
  return (
    <div className="flex pt-2">
      <Button
        size="xl"
        onClick={onClick}
        disabled={disabled}
        aria-keyshortcuts={shortcut}
      >
        {label}
        <Kbd size="exam" aria-hidden>
          {keys}
        </Kbd>
      </Button>
    </div>
  );
}
