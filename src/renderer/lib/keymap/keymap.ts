/**
 * BR-19 — MỘT keymap dùng chung cho mọi màn thi (device check SCR-21 và exam
 * SCR-23). Mọi phím tắt tùy biến đều dùng Ctrl. Matcher thuần ở đây trả về một
 * *hành động trung tính*; mỗi màn tự diễn giải (vd. Ctrl+1 = "nghe thấy" ở device
 * check, = "chọn A" ở màn thi) — nhờ vậy ý nghĩa phím nhất quán một chỗ.
 */

export type KeymapAction =
  | { kind: "primary" } // Ctrl+Enter — bắt đầu / tiếp tục / thử lại / hành động chính
  | { kind: "submitExam" } // Ctrl+Shift+Enter — nộp bài
  | { kind: "repeat" } // Ctrl+5 — đọc lại / phát lại
  | { kind: "settings" } // Ctrl+6 — open the Accessibility settings
  | { kind: "choice"; n: 1 | 2 | 3 | 4 } // Ctrl+1..4
  | { kind: "prev" } // Ctrl+← — câu / thiết bị trước
  | { kind: "next" }; // Ctrl+→ — câu / thiết bị sau

/** Phần tối thiểu của KeyboardEvent mà matcher cần (dễ test, không cần DOM). */
export interface KeyCombo {
  ctrlKey: boolean;
  shiftKey?: boolean;
  key: string;
}

export function matchKeymap(event: KeyCombo): KeymapAction | null {
  if (!event.ctrlKey) return null; // BR-19: phím tắt không-Ctrl bị bỏ qua
  switch (event.key) {
    case "Enter":
      return event.shiftKey ? { kind: "submitExam" } : { kind: "primary" };
    case "1":
    case "2":
    case "3":
    case "4":
      return { kind: "choice", n: Number(event.key) as 1 | 2 | 3 | 4 };
    case "5":
      return { kind: "repeat" };
    case "6":
      return { kind: "settings" };
    case "ArrowLeft":
      return { kind: "prev" };
    case "ArrowRight":
      return { kind: "next" };
    default:
      return null;
  }
}
