import { describe, expect, it } from "vitest";
import { matchShortcut, parseKeyCombination, userShortcutBindings, type ShortcutKeyEvent } from "./userShortcuts";

const press = (code: string, mods: Partial<ShortcutKeyEvent> = {}): ShortcutKeyEvent => ({
  code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, target: document.body, ...mods,
});

describe("parseKeyCombination", () => {
  it("reads the exam service's normalised combinations", () => {
    expect(parseKeyCombination("Ctrl+Shift+KeyN")).toEqual({ ctrl: true, alt: false, shift: true, meta: false, code: "KeyN" });
    expect(parseKeyCombination("Alt+Digit1")).toEqual({ ctrl: false, alt: true, shift: false, meta: false, code: "Digit1" });
    expect(parseKeyCombination("meta + ArrowRight")).toEqual({ ctrl: false, alt: false, shift: false, meta: true, code: "ArrowRight" });
  });

  it("refuses what the exam service would not have saved", () => {
    for (const text of ["KeyN", "Shift+KeyN", "Ctrl", "Ctrl+KeyN+KeyM", "Ctrl+Ctrl+KeyN", "Ctrl+F5", "Ctrl+a", ""]) {
      expect(parseKeyCombination(text), text).toBeNull();
    }
  });
});

describe("userShortcutBindings", () => {
  it("keeps enabled shortcuts for actions the player offers, first one per combination", () => {
    const bindings = userShortcutBindings([
      { actionCode: "NEXT_QUESTION", keyCombination: "Alt+KeyN", isEnabled: true },
      { actionCode: "PREVIOUS_QUESTION", keyCombination: "Alt+KeyP", isEnabled: false },
      { actionCode: "SOMETHING_NEW", keyCombination: "Alt+KeyS", isEnabled: true },
      { actionCode: "TOGGLE_OPTION_A", keyCombination: "not a combination", isEnabled: true },
      { actionCode: "read_focused_content", keyCombination: "Alt+KeyN", isEnabled: true },
      { actionCode: "ACTIVATE_FOCUSED_ITEM", keyCombination: "Ctrl+Enter", isEnabled: true },
    ]);
    expect(bindings.map((binding) => binding.action)).toEqual(["nextQuestion", "activate"]);
  });
});

describe("matchShortcut", () => {
  const bindings = userShortcutBindings([
    { actionCode: "NEXT_QUESTION", keyCombination: "Ctrl+KeyZ", isEnabled: true },
    { actionCode: "TOGGLE_OPTION_A", keyCombination: "Ctrl+Alt+KeyQ", isEnabled: true },
    { actionCode: "TOGGLE_OPTION_B", keyCombination: "Alt+Digit2", isEnabled: true },
  ]);

  it("needs exactly the bound modifiers", () => {
    expect(matchShortcut(bindings, press("Digit2", { altKey: true }))?.action).toBe("optionB");
    expect(matchShortcut(bindings, press("Digit2", { altKey: true, shiftKey: true }))).toBeNull();
    expect(matchShortcut(bindings, press("Digit2"))).toBeNull();
  });

  it("leaves text editing keys and AltGr characters to a text field", () => {
    const field = document.createElement("textarea");
    expect(matchShortcut(bindings, press("KeyZ", { ctrlKey: true }))?.action).toBe("nextQuestion");
    expect(matchShortcut(bindings, press("KeyZ", { ctrlKey: true, target: field }))).toBeNull();
    expect(matchShortcut(bindings, press("KeyQ", { ctrlKey: true, altKey: true, target: field }))?.action).toBe("optionA");
    expect(matchShortcut(bindings, press("KeyQ", { ctrlKey: true, altKey: true, altGraph: true, target: field }))).toBeNull();
    expect(matchShortcut(bindings, press("Digit2", { altKey: true, target: field }))?.action).toBe("optionB");
  });
});
