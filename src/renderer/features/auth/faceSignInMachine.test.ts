import { describe, expect, it } from "vitest";
import {
  MAX_FACE_FAILURES,
  canRetryFaceSignIn,
  faceSignInReducer,
  initialFaceSignInState,
  shouldFocusEmailOnFailure,
} from "./faceSignInMachine";

const sampleMatch = {
  ticket: "abc123",
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
  displayName: "Nguyen Van A",
  universityName: "FPT University",
};

describe("faceSignInReducer", () => {
  it("walks through the full happy path", () => {
    let s = faceSignInReducer(initialFaceSignInState, { type: "START" });
    expect(s.phase).toBe("opening");
    const runId = s.runId;

    s = faceSignInReducer(s, { type: "CAMERA_OPENED", runId });
    expect(s.phase).toBe("framing");

    s = faceSignInReducer(s, { type: "FRAMES_CAPTURED", runId });
    expect(s.phase).toBe("matching");

    s = faceSignInReducer(s, { type: "MATCHED", runId, match: sampleMatch });
    expect(s.phase).toBe("confirming");
    expect(s.match).toEqual(sampleMatch);

    s = faceSignInReducer(s, { type: "CONFIRM_YES" });
    expect(s.phase).toBe("signing-in");

    s = faceSignInReducer(s, { type: "SIGN_IN_SUCCEEDED", runId });
    expect(s.phase).toBe("idle");
    expect(s.match).toBeNull();
    expect(s.failures).toBe(0);
  });

  it("cancels from opening, framing, matching, and confirming and ignores late responses", () => {
    for (const stopAt of ["opening", "framing", "matching", "confirming"] as const) {
      let s = faceSignInReducer(initialFaceSignInState, { type: "START" });
      const runId = s.runId;
      if (stopAt === "framing" || stopAt === "matching" || stopAt === "confirming") {
        s = faceSignInReducer(s, { type: "CAMERA_OPENED", runId });
      }
      if (stopAt === "matching" || stopAt === "confirming") {
        s = faceSignInReducer(s, { type: "FRAMES_CAPTURED", runId });
      }
      if (stopAt === "confirming") {
        s = faceSignInReducer(s, { type: "MATCHED", runId, match: sampleMatch });
      }

      s = faceSignInReducer(s, { type: "CANCEL" });
      expect(s.phase).toBe("idle");
      expect(s.match).toBeNull();

      // Stale events from the cancelled run must be ignored.
      expect(faceSignInReducer(s, { type: "CAMERA_OPENED", runId })).toBe(s);
      expect(faceSignInReducer(s, { type: "FRAMES_CAPTURED", runId })).toBe(s);
      expect(faceSignInReducer(s, { type: "MATCHED", runId, match: sampleMatch })).toBe(s);
      expect(faceSignInReducer(s, { type: "FAILED", runId, reason: "no-match" })).toBe(s);
    }
  });

  it("drops the ticket on CONFIRM_NO", () => {
    let s = faceSignInReducer(initialFaceSignInState, { type: "START" });
    const runId = s.runId;
    s = faceSignInReducer(s, { type: "FRAMES_CAPTURED", runId });
    s = faceSignInReducer(s, { type: "MATCHED", runId, match: sampleMatch });
    s = faceSignInReducer(s, { type: "CONFIRM_NO" });
    expect(s.phase).toBe("idle");
    expect(s.match).toBeNull();
  });

  it("moves to failed ticket-invalid when ticket expires", () => {
    let s = faceSignInReducer(initialFaceSignInState, { type: "START" });
    const runId = s.runId;
    s = faceSignInReducer(s, { type: "FRAMES_CAPTURED", runId });
    s = faceSignInReducer(s, { type: "MATCHED", runId, match: sampleMatch });
    s = faceSignInReducer(s, { type: "TICKET_EXPIRED", runId });
    expect(s.phase).toBe("failed");
    expect(s.failure).toBe("ticket-invalid");
    expect(s.failures).toBe(1);
    expect(canRetryFaceSignIn(s)).toBe(true);
  });

  it("disables retry and focuses email after 3 failures", () => {
    let s = initialFaceSignInState;
    for (let i = 0; i < MAX_FACE_FAILURES; i += 1) {
      s = faceSignInReducer(s, { type: "START" });
      s = faceSignInReducer(s, { type: "FAILED", runId: s.runId, reason: "no-match" });
    }
    expect(s.failures).toBe(3);
    expect(canRetryFaceSignIn(s)).toBe(false);
    expect(shouldFocusEmailOnFailure(s)).toBe(true);
    expect(faceSignInReducer(s, { type: "START" })).toBe(s);
  });

  it("marks unavailable permanently until restart on FACE_UNAVAILABLE", () => {
    let s = faceSignInReducer(initialFaceSignInState, { type: "START" });
    s = faceSignInReducer(s, { type: "FAILED", runId: s.runId, reason: "unavailable" });
    expect(s.unavailable).toBe(true);
    expect(canRetryFaceSignIn(s)).toBe(false);
    expect(shouldFocusEmailOnFailure(s)).toBe(true);
  });
});
