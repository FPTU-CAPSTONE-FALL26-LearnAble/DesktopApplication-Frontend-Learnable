import { describe, expect, it } from "vitest";
import { distinctOutputs } from "./audioOutputs";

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
