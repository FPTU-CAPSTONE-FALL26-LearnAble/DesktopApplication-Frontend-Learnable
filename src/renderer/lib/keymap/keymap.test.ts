import { describe, expect, it } from "vitest";
import { matchKeymap } from "./keymap";

describe("shared keymap matcher (BR-19)", () => {
  it("Ctrl+Enter → primary; Ctrl+Shift+Enter → submitExam", () => {
    expect(matchKeymap({ ctrlKey: true, key: "Enter" })).toEqual({
      kind: "primary",
    });
    expect(
      matchKeymap({ ctrlKey: true, shiftKey: true, key: "Enter" }),
    ).toEqual({ kind: "submitExam" });
  });

  it("Ctrl+1..4 → choice", () => {
    expect(matchKeymap({ ctrlKey: true, key: "1" })).toEqual({
      kind: "choice",
      n: 1,
    });
    expect(matchKeymap({ ctrlKey: true, key: "2" })).toEqual({
      kind: "choice",
      n: 2,
    });
  });

  it("Ctrl+5 → repeat; Ctrl+←/→ → prev/next", () => {
    expect(matchKeymap({ ctrlKey: true, key: "5" })).toEqual({ kind: "repeat" });
    expect(matchKeymap({ ctrlKey: true, key: "6" })).toEqual({ kind: "settings" });
    expect(matchKeymap({ ctrlKey: true, key: "ArrowLeft" })).toEqual({
      kind: "prev",
    });
    expect(matchKeymap({ ctrlKey: true, key: "ArrowRight" })).toEqual({
      kind: "next",
    });
  });

  it("phím không-Ctrl bị bỏ qua (BR-19)", () => {
    expect(matchKeymap({ ctrlKey: false, key: "Enter" })).toBeNull();
    expect(matchKeymap({ ctrlKey: false, key: "1" })).toBeNull();
  });

  it("tổ hợp Ctrl không ánh xạ → null", () => {
    expect(matchKeymap({ ctrlKey: true, key: "9" })).toBeNull();
    expect(matchKeymap({ ctrlKey: true, key: "a" })).toBeNull();
  });
});
