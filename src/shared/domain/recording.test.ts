import { describe, expect, it } from "vitest";
import { cameraRuleOf, type RecordingPolicy } from "./recording";

const policy = (change: Partial<RecordingPolicy>): RecordingPolicy => ({
  enabled: true, recordingRequired: true, cameraUnavailablePolicy: "Block", policyVersion: "v1", retentionDays: 30,
  consentAccepted: false, uploadGraceSeconds: 0, segmentDurationSeconds: 60, uploadJitterMaxSeconds: 0, maxSegmentSizeBytes: 1, ...change,
});

describe("cameraRuleOf", () => {
  it("follows the camera-unavailable policy when the camera is recorded", () => {
    expect(cameraRuleOf(policy({ cameraUnavailablePolicy: "Block" }))).toBe("required");
    expect(cameraRuleOf(policy({ cameraUnavailablePolicy: "AllowWithFlag" }))).toBe("flag");
    expect(cameraRuleOf(policy({ cameraUnavailablePolicy: "Allow" }))).toBe("optional");
  });

  it("asks nothing of the camera when it is not recorded", () => {
    expect(cameraRuleOf(policy({ recordingRequired: false, cameraUnavailablePolicy: "Block" }))).toBe("optional");
  });
});
