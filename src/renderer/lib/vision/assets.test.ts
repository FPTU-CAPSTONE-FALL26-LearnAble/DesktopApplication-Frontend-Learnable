import { describe, expect, it } from "vitest";
import { GESTURE_MODEL_URL, MEDIAPIPE_WASM_URL, PERSON_MODEL_URL } from "./assets";

describe("MediaPipe asset locations", () => {
  it("loads the runtime and both models from the app's own files, never another host", () => {
    for (const url of [MEDIAPIPE_WASM_URL, GESTURE_MODEL_URL, PERSON_MODEL_URL]) {
      expect(url.startsWith(`${import.meta.env.BASE_URL}mediapipe/`)).toBe(true);
      expect(url).not.toMatch(/^[a-z]+:\/\//i);
    }
  });
});
