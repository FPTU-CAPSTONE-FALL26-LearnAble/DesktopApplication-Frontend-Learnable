import { describe, expect, it } from "vitest";
import { isGestureKey } from "./useGestureKey";

const key = (over: Partial<Parameters<typeof isGestureKey>[0]> = {}) => ({ code: "KeyG", altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, ...over });

describe("isGestureKey", () => {
  it("accepts Alt+G by physical key", () => expect(isGestureKey(key())).toBe(true));
  it("rejects other modifiers, AltGr and other keys", () => {
    expect(isGestureKey(key({ shiftKey: true }))).toBe(false);
    expect(isGestureKey(key({ ctrlKey: true }))).toBe(false);
    expect(isGestureKey(key({ altKey: false }))).toBe(false);
    expect(isGestureKey(key({ code: "KeyR" }))).toBe(false);
    expect(isGestureKey(key({ getModifierState: () => true }))).toBe(false);
  });
});
