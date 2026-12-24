import type { FaceBox } from "./personDetector";

export type FramingStatus =
  | "noImage"
  | "noFace"
  | "multipleFaces"
  | "tooSmall"
  | "tooLarge"
  | "moveLeft"
  | "moveRight"
  | "lowerHead"
  | "raiseHead"
  | "good";

/** Starting limits from the Face Sign-In spec (A4). */
export const FRAMING_MIN_WIDTH = 0.2;
export const FRAMING_MAX_WIDTH = 0.6;
export const FRAMING_MIN_CENTER = 0.25;
export const FRAMING_MAX_CENTER = 0.75;

/** Timing rules for spoken framing guidance (spec A4). */
export const INSTRUCTION_HOLD_MS = 1_000;
export const INSTRUCTION_MIN_GAP_MS = 3_000;
export const INSTRUCTION_REPEAT_GAP_MS = 6_000;
/** Subtle steady pulse interval while the student stays in good framing. */
export const IN_FRAME_PULSE_MS = 500;

export type FramingCue = "inFrame" | "outOfFrame" | null;

/**
 * Pure helper deciding which audio cue (if any) to play as framing changes:
 * - Entering `"good"` plays `"inFrame"` immediately.
 * - Staying `"good"` pulses `"inFrame"` every `IN_FRAME_PULSE_MS` so the student knows to hold still.
 * - Leaving `"good"` plays `"outOfFrame"` immediately so the student knows to recenter.
 */
export function framingCueForTransition(
  prevStatus: FramingStatus | null,
  nextStatus: FramingStatus,
  nowMs: number,
  lastInFrameCueAt: number | null,
): { cue: FramingCue; lastInFrameCueAt: number | null } {
  if (nextStatus === "good") {
    if (prevStatus !== "good" || lastInFrameCueAt === null || nowMs - lastInFrameCueAt >= IN_FRAME_PULSE_MS) {
      return { cue: "inFrame", lastInFrameCueAt: nowMs };
    }
    return { cue: null, lastInFrameCueAt };
  }
  if (prevStatus === "good") {
    return { cue: "outOfFrame", lastInFrameCueAt: null };
  }
  return { cue: null, lastInFrameCueAt: null };
}

/**
 * Pure framing check for a single unmirrored camera frame.
 * Because the raw camera image is not mirrored, a face on the left of the image
 * (centerX < 0.25) means the student is too far to their own right, so they should
 * move to their left.
 */
export function evaluateFraming(input: {
  hasImage: boolean;
  faces: readonly FaceBox[];
}): FramingStatus {
  if (!input.hasImage) return "noImage";
  if (input.faces.length === 0) return "noFace";
  if (input.faces.length > 1) return "multipleFaces";

  const face = input.faces[0];
  if (face.width < FRAMING_MIN_WIDTH) return "tooSmall";
  if (face.width > FRAMING_MAX_WIDTH) return "tooLarge";

  const centerX = face.x + face.width / 2;
  const centerY = face.y + face.height / 2;

  if (centerX < FRAMING_MIN_CENTER) return "moveLeft";
  if (centerX > FRAMING_MAX_CENTER) return "moveRight";
  if (centerY < FRAMING_MIN_CENTER) return "lowerHead";
  if (centerY > FRAMING_MAX_CENTER) return "raiseHead";

  return "good";
}

export interface InstructionPacerState {
  candidate: FramingStatus | null;
  candidateSince: number;
  lastSpoken: FramingStatus | null;
  lastSpokenAt: number | null;
  lastSpokenByStatus: Partial<Record<FramingStatus, number>>;
}

export function initialPacerState(): InstructionPacerState {
  return {
    candidate: null,
    candidateSince: 0,
    lastSpoken: null,
    lastSpokenAt: null,
    lastSpokenByStatus: {},
  };
}

/**
 * Decides whether to speak a framing instruction now:
 * - only after the same status has been true for 1 second
 * - at least 3 seconds between any two spoken instructions
 * - at least 6 seconds before repeating the same instruction
 */
export function stepInstructionPacer(
  state: InstructionPacerState,
  status: FramingStatus,
  nowMs: number,
): { state: InstructionPacerState; speak: FramingStatus | null } {
  const sameCandidate = state.candidate === status;
  const candidateSince = sameCandidate ? state.candidateSince : nowMs;
  const next: InstructionPacerState = {
    ...state,
    candidate: status,
    candidateSince,
  };

  if (nowMs - candidateSince < INSTRUCTION_HOLD_MS) {
    return { state: next, speak: null };
  }
  if (next.lastSpokenAt !== null && nowMs - next.lastSpokenAt < INSTRUCTION_MIN_GAP_MS) {
    return { state: next, speak: null };
  }
  const previousForStatus = next.lastSpokenByStatus[status];
  if (previousForStatus !== undefined && nowMs - previousForStatus < INSTRUCTION_REPEAT_GAP_MS) {
    return { state: next, speak: null };
  }

  return {
    state: {
      ...next,
      lastSpoken: status,
      lastSpokenAt: nowMs,
      lastSpokenByStatus: { ...next.lastSpokenByStatus, [status]: nowMs },
    },
    speak: status,
  };
}
