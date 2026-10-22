import { describe, expect, it } from "vitest";
import { excludeVirtualCameras, isVirtualCamera } from "./virtualCameraBlocklist";

describe("virtual camera blocklist", () => {
  it("nhận diện camera ảo theo nhãn", () => {
    expect(isVirtualCamera("OBS Virtual Camera")).toBe(true);
    expect(isVirtualCamera("ManyCam Virtual Webcam")).toBe(true);
    expect(isVirtualCamera("Snap Camera")).toBe(true);
    expect(isVirtualCamera("DroidCam Source")).toBe(true);
  });

  it("giữ lại camera thật", () => {
    expect(isVirtualCamera("Integrated Webcam")).toBe(false);
    expect(isVirtualCamera("Logitech C920")).toBe(false);
  });

  it("lọc camera ảo khỏi danh sách (spec §10 kịch bản 6)", () => {
    const devices = [
      { deviceId: "a", label: "Integrated Webcam" },
      { deviceId: "b", label: "OBS Virtual Camera" },
      { deviceId: "c", label: "Logitech C920" },
    ];
    expect(excludeVirtualCameras(devices).map((d) => d.deviceId)).toEqual([
      "a",
      "c",
    ]);
  });
});
