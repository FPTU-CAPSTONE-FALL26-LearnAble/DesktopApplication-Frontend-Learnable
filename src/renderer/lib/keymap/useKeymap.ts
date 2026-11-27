import { useEffect, useRef } from "react";
import { matchKeymap, type KeymapAction } from "./keymap";

/**
 * Gắn keymap dùng chung (BR-19) vào window. Khi một tổ hợp Ctrl khớp, chặn hành
 * vi mặc định rồi gọi `onAction`. Giữ handler trong ref để không gắn lại listener
 * mỗi lần render.
 *
 * While a dialog is open the screen behind it is out of reach, so its shortcuts are too: Ctrl+Enter in the
 * Accessibility settings must not press the screen's main button.
 */
export function useKeymap(
  onAction: (action: KeymapAction) => void,
  enabled = true,
): void {
  const onActionRef = useRef(onAction);
  onActionRef.current = onAction;

  useEffect(() => {
    if (!enabled) return;
    const handler = (event: KeyboardEvent): void => {
      const action = matchKeymap(event);
      if (!action || document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return;
      event.preventDefault();
      onActionRef.current(action);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [enabled]);
}
