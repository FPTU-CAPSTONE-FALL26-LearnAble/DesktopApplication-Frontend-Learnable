import { describe, expect, it } from "vitest";
import { DEFAULT_GESTURE_SETTINGS, type GestureSettings } from "@shared/domain/gestures";
import type { UserShortcut } from "@shared/contracts/userShortcuts";
import { playerControls } from "./playerControls";

const NO_GESTURES: GestureSettings = { ...DEFAULT_GESTURE_SETTINGS, enabled: false, bindings: {} };
const base = { shortcuts: [] as UserShortcut[], gestures: NO_GESTURES, gesturesUsable: true, gestureMode: "gesture" as const };

describe("playerControls", () => {
  it("lists the student's honoured shortcuts as keys, then the player's own keys", () => {
    const { keyboard } = playerControls({ ...base, shortcuts: [
      { actionCode: "NEXT_QUESTION", keyCombination: "Ctrl+Shift+ArrowRight", isEnabled: true },
      { actionCode: "TOGGLE_OPTION_A", keyCombination: "Alt+Digit1", isEnabled: true },
      { actionCode: "PREVIOUS_QUESTION", keyCombination: "Alt+KeyP", isEnabled: false },
      { actionCode: "SOMETHING_NEW", keyCombination: "Alt+KeyQ", isEnabled: true },
    ] });
    expect(keyboard).toEqual([
      { action: "Next question", keys: ["Ctrl", "Shift", "Right arrow"] },
      { action: "Choose option A", keys: ["Alt", "1"] },
      { action: "Play the question's recording again", keys: ["Ctrl", "5"] },
      { action: "Play the question's recording, then each option's", keys: ["Ctrl", "Shift", "5"] },
      { action: "Play an option's recording without choosing it (1 for A to 4 for D)", keys: ["Ctrl", "1 to 4"] },
      { action: "Stop the recording", keys: ["Esc"] },
      { action: "Submit exam", keys: ["Ctrl", "Shift", "Enter"] },
      { action: "Show or hide this list", keys: ["F1"] },
    ]);
  });

  it("leaves out a built-in key the student bound to something else", () => {
    const { keyboard } = playerControls({ ...base, shortcuts: [{ actionCode: "READ_FOCUSED_CONTENT", keyCombination: "Ctrl+Digit5", isEnabled: true }] });
    expect(keyboard.map(row => row.action)).toEqual(["Read what has focus", "Play the question's recording, then each option's",
      "Play an option's recording without choosing it (1 for A to 4 for D)", "Stop the recording", "Submit exam", "Show or hide this list"]);
  });

  it("lists the gestures in force, or none when gesture input is off", () => {
    expect(playerControls({ ...base, gestures: DEFAULT_GESTURE_SETTINGS }).gestures).toEqual([
      { action: "Next question", gesture: "Open palm" },
      { action: "Previous question", gesture: "Thumb down" },
      { action: "Choose the next option", gesture: "Thumb up" },
      { action: "Submit the exam (opens the confirmation)", gesture: "Closed fist held for 5 seconds" },
    ]);
    expect(playerControls(base)).toMatchObject({ gestures: null, notes: [] });
  });

  it("says why listed gestures do nothing right now", () => {
    expect(playerControls({ ...base, gestures: DEFAULT_GESTURE_SETTINGS, gesturesUsable: false }).notes)
      .toEqual([expect.stringMatching(/^Hand gestures cannot be used on this computer/)]);
    expect(playerControls({ ...base, gestures: DEFAULT_GESTURE_SETTINGS, gestureMode: "keyboard" }).notes)
      .toEqual([expect.stringMatching(/^Gesture input is switched off/)]);
  });
});
