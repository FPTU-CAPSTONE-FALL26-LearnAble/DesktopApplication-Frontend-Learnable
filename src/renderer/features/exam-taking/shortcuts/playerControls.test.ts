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
      { action: "Play the question's recording again, or read the question where it has none. Off a question, say where you are and what comes next", keys: ["Ctrl", "5"] },
      { action: "Read the question through: its number, the question, then each option", keys: ["Ctrl", "Shift", "5"] },
      { action: "Say how much time is left", keys: ["Ctrl", "T"] },
      { action: "Play an option's recording without choosing it (1 for A to 4 for D); while reading through, jump to that option", keys: ["Ctrl", "1 to 4"] },
      { action: "Choose the option being read", keys: ["Ctrl", "Enter"] },
      { action: "On a choice question, open the next question", keys: ["Ctrl", "Right arrow"] },
      { action: "On a choice question, open the previous question", keys: ["Ctrl", "Left arrow"] },
      { action: "Stop the recording", keys: ["Esc"] },
      { action: "Submit exam", keys: ["Ctrl", "Shift", "Enter"] },
      { action: "Show or hide this list", keys: ["F1"] },
    ]);
  });

  it("leaves out a built-in key the student bound to something else", () => {
    const { keyboard } = playerControls({ ...base, shortcuts: [{ actionCode: "READ_FOCUSED_CONTENT", keyCombination: "Ctrl+Digit5", isEnabled: true }] });
    expect(keyboard.map(row => row.action)).toEqual(["Read what has focus", "Read the question through: its number, the question, then each option",
      "Say how much time is left", "Play an option's recording without choosing it (1 for A to 4 for D); while reading through, jump to that option", "Choose the option being read", "On a choice question, open the next question",
      "On a choice question, open the previous question", "Stop the recording", "Submit exam", "Show or hide this list"]);
  });

  it("leaves out Ctrl+Right when the student's own shortcut uses it", () => {
    const { keyboard } = playerControls({ ...base, shortcuts: [{ actionCode: "NEXT_QUESTION", keyCombination: "Ctrl+ArrowRight", isEnabled: true }] });
    expect(keyboard.filter(row => row.keys.join("+") === "Ctrl+Right arrow")).toEqual([{ action: "Next question", keys: ["Ctrl", "Right arrow"] }]);
    expect(keyboard.map(row => row.action)).toContain("On a choice question, open the previous question");
  });

  it("leaves out Ctrl+Right and Ctrl+Left on a paper with no choice questions, where they do nothing", () => {
    const { keyboard } = playerControls({ ...base, choiceQuestions: false });
    expect(keyboard.map(row => row.action)).not.toContain("On a choice question, open the next question");
    expect(keyboard.map(row => row.action)).not.toContain("On a choice question, open the previous question");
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
