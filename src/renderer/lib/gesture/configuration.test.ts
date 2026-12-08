import { describe, expect, it, vi } from "vitest";
import type { GestureConfiguration } from "@shared/contracts/gestureConfiguration";
import { gestureSetupFrom } from "./configuration";

vi.mock("@mediapipe/tasks-vision", () => ({ FilesetResolver: {}, GestureRecognizer: {} }));
const { GESTURE_CODES } = await import("./recognizer");

const configuration = (bindings: GestureConfiguration["bindings"]): GestureConfiguration => ({
  isEnabled: true, confidenceThreshold: 0.85, holdDurationMs: 500, cooldownMs: 1000, requireRelease: true, bindings,
});

describe("gestureSetupFrom", () => {
  it("honours thumb down, two fingers and one finger", () => {
    const setup = gestureSetupFrom(configuration([
      { gestureCode: "THUMB_DOWN", actionCode: "TOGGLE_OPTION_C", isEnabled: true },
      { gestureCode: "TWO_FINGERS", actionCode: "PREVIOUS_ITEM", isEnabled: true },
      { gestureCode: "ONE_FINGER", actionCode: "NEXT_ITEM", isEnabled: true },
    ]));
    expect(setup.ignored).toEqual([]);
    expect(setup.settings).toMatchObject({ enabled: true, bindings: { THUMB_DOWN: "optionC", TWO_FINGERS: "prev", ONE_FINGER: "next" } });
  });

  it("honours reading focused content and reports the actions the player does not offer yet", () => {
    const setup = gestureSetupFrom(configuration([
      { gestureCode: "THUMB_UP", actionCode: "READ_FOCUSED_CONTENT", isEnabled: true },
      { gestureCode: "OPEN_PALM", actionCode: "ACTIVATE_FOCUSED_ITEM", isEnabled: true },
      { gestureCode: "CLOSED_FIST", actionCode: "TOGGLE_AUDIO_PLAYBACK", isEnabled: true },
    ]));
    expect(setup.settings.bindings).toEqual({ THUMB_UP: "read" });
    expect(setup.ignored.map(({ actionCode, reason }) => [actionCode, reason])).toEqual([
      ["ACTIVATE_FOCUSED_ITEM", "action"], ["TOGGLE_AUDIO_PLAYBACK", "reserved"],
    ]);
  });

  it("reserves the closed fist for holding to submit, whatever it is bound to", () => {
    const setup = gestureSetupFrom(configuration([
      { gestureCode: "CLOSED_FIST", actionCode: "PREVIOUS_ITEM", isEnabled: true },
      { gestureCode: "OPEN_PALM", actionCode: "NEXT_ITEM", isEnabled: true },
    ]));
    expect(setup.settings.bindings).toEqual({ OPEN_PALM: "next" });
    expect(setup.ignored).toEqual([{ gestureCode: "CLOSED_FIST", actionCode: "PREVIOUS_ITEM", reason: "reserved" }]);
  });

  it("reports the catalog gestures the recognizer cannot produce yet", () => {
    const setup = gestureSetupFrom(configuration([
      { gestureCode: "THREE_FINGERS", actionCode: "NEXT_ITEM", isEnabled: true },
      { gestureCode: "FOUR_FINGERS", actionCode: "PREVIOUS_ITEM", isEnabled: true },
      { gestureCode: "PINCH", actionCode: "TOGGLE_OPTION_A", isEnabled: true },
    ]));
    expect(setup.ignored.map(({ gestureCode, reason }) => [gestureCode, reason])).toEqual([
      ["THREE_FINGERS", "gesture"], ["FOUR_FINGERS", "gesture"], ["PINCH", "gesture"],
    ]);
    // Nothing usable is left, so gesture input is not offered.
    expect(setup.settings.enabled).toBe(false);
  });
});

describe("recognizer gesture codes", () => {
  it("names every MediaPipe category the exam service has a code for", () => {
    expect(GESTURE_CODES).toEqual({
      Open_Palm: "OPEN_PALM", Closed_Fist: "CLOSED_FIST", Thumb_Up: "THUMB_UP",
      Thumb_Down: "THUMB_DOWN", Victory: "TWO_FINGERS", Pointing_Up: "ONE_FINGER",
    });
  });
});
