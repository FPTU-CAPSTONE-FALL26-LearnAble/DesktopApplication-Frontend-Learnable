import { useEffect } from "react";
import { logProctoringEvent } from "@/api/proctoring";

/**
 * API-20: ghi sự kiện rời/quay lại cửa sổ trong lúc thi.
 * Chỉ ghi log — mọi phán xét thuộc về giám thị, không phải client.
 */
export function useProctoring(attemptId: string, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const report = (type: "window-blur" | "window-focus") => () => {
      void logProctoringEvent({ sessionId: attemptId, type, at: new Date().toISOString() }).catch(() => {});
    };
    const onBlur = report("window-blur");
    const onFocus = report("window-focus");
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
    };
  }, [attemptId, enabled]);
}
