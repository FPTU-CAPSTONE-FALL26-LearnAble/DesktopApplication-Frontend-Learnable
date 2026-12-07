import { describe, expect, it } from "vitest";
import { buildMelodicChimeWav, distinctOutputs } from "./audioOutputs";

const device = (deviceId: string, label: string, groupId: string) => ({ deviceId, label, groupId });

describe("distinctOutputs", () => {
  it("lists each Windows output once, the system default first and named without its prefix", () => {
    expect(distinctOutputs([
      device("default", "Default - Headphones (Senary Audio)", "g1"),
      device("communications", "Communications - Headphones (Senary Audio)", "g1"),
      device("a1", "Headphones (Senary Audio)", "g1"),
      device("b1", "Speakers (Realtek)", "g2"),
      device("c1", "Monitor (HDMI)", "g3"),
    ])).toEqual([
      { deviceId: "default", label: "Headphones (Senary Audio)" },
      { deviceId: "b1", label: "Speakers (Realtek)" },
      { deviceId: "c1", label: "Monitor (HDMI)" },
    ]);
  });

  it("keeps unlabelled outputs (no permission yet) as generic speakers", () => {
    expect(distinctOutputs([device("default", "", ""), device("x", "", "")])).toEqual([
      { deviceId: "default", label: "Speaker" },
      { deviceId: "x", label: "Speaker" },
    ]);
  });
});

function readAscii(view: DataView, offset: number, length: number): string {
  return String.fromCharCode(...Array.from({ length }, (_, i) => view.getUint8(offset + i)));
}

function zeroCrossings(view: DataView, startFrame: number, endFrame: number): number {
  let crossings = 0;
  let prev = view.getInt16(44 + startFrame * 2, true);
  for (let i = startFrame + 1; i < endFrame; i += 1) {
    const curr = view.getInt16(44 + i * 2, true);
    if ((prev < 0 && curr >= 0) || (prev >= 0 && curr < 0)) crossings += 1;
    prev = curr;
  }
  return crossings;
}

describe("buildMelodicChimeWav", () => {
  it("produces a valid 1.2 s 16-bit mono PCM WAV with safe amplitude and click-free edges", () => {
    const buffer = buildMelodicChimeWav();
    const view = new DataView(buffer);
    const sampleRate = view.getUint32(24, true);
    const dataBytes = view.getUint32(40, true);
    const frames = dataBytes / 2;

    expect(readAscii(view, 0, 4)).toBe("RIFF");
    expect(readAscii(view, 8, 4)).toBe("WAVE");
    expect(readAscii(view, 12, 4)).toBe("fmt ");
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(sampleRate).toBe(44_100);
    expect(view.getUint16(34, true)).toBe(16); // 16-bit
    expect(readAscii(view, 36, 4)).toBe("data");
    expect(buffer.byteLength).toBe(44 + dataBytes);
    expect(frames / sampleRate).toBeCloseTo(1.2, 2);

    let peak = 0;
    for (let i = 0; i < frames; i += 1) {
      const abs = Math.abs(view.getInt16(44 + i * 2, true));
      if (abs > peak) peak = abs;
    }
    expect(peak).toBeGreaterThan(15_000);
    expect(peak).toBeLessThan(25_000);
    expect(Math.abs(view.getInt16(44, true))).toBe(0);
    expect(Math.abs(view.getInt16(44 + (frames - 1) * 2, true))).toBeLessThan(50);
  });

  it("rises in pitch across the chime instead of playing a single-pitch beep", () => {
    const view = new DataView(buildMelodicChimeWav());
    // Compare zero-crossing rate in the opening C5 window (0.02–0.12 s) vs the final C6 tail (0.70–0.80 s).
    const earlyCrossings = zeroCrossings(view, Math.floor(0.02 * 44_100), Math.floor(0.12 * 44_100));
    const lateCrossings = zeroCrossings(view, Math.floor(0.70 * 44_100), Math.floor(0.80 * 44_100));
    expect(lateCrossings).toBeGreaterThan(earlyCrossings * 1.5);
  });
});
