import { describe, expect, it } from "vitest";
import { rms, VOICE_LEVEL } from "./microphone";

describe("microphone level", () => {
  it("is zero for silence and an empty block", () => {
    expect(rms(new Float32Array(256))).toBe(0);
    expect(rms(new Float32Array(0))).toBe(0);
  });

  it("puts speech above the voice level and room noise below it", () => {
    const speech = Float32Array.from({ length: 2048 }, (_, i) => 0.3 * Math.sin(i / 8));
    const hiss = Float32Array.from({ length: 2048 }, (_, i) => 0.01 * Math.sin(i * 1.7));
    expect(rms(speech)).toBeGreaterThan(VOICE_LEVEL);
    expect(rms(hiss)).toBeLessThan(VOICE_LEVEL);
  });
});
