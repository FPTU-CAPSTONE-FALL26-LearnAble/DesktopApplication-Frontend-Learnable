/**
 * Tracks whether a hand (or an unobstructed camera image) is still present during gesture input.
 * Fires once when either the camera stays occluded (covered lens) or no hand is seen for the timeout.
 */
export interface HandPresenceOptions {
  /** Milliseconds with no hand landmarks before falling back to keyboard input. */
  noHandTimeoutMs?: number;
  /** Milliseconds with a covered/dark camera image before falling back to keyboard input. */
  occludedTimeoutMs?: number;
}

export interface HandPresenceSample {
  handVisible: boolean;
  occluded: boolean;
  now: number;
}

export const DEFAULT_NO_HAND_TIMEOUT_MS = 5000;
export const DEFAULT_OCCLUDED_TIMEOUT_MS = 2000;

export function createHandPresenceTracker(opts: HandPresenceOptions = {}) {
  const noHandTimeoutMs = opts.noHandTimeoutMs ?? DEFAULT_NO_HAND_TIMEOUT_MS;
  const occludedTimeoutMs = opts.occludedTimeoutMs ?? DEFAULT_OCCLUDED_TIMEOUT_MS;
  let lastHandSeenAt: number | null = null;
  let occludedSince: number | null = null;
  let lost = false;

  return (sample: HandPresenceSample): boolean => {
    if (lost) return false;
    if (lastHandSeenAt === null) lastHandSeenAt = sample.now;

    if (sample.occluded) {
      if (occludedSince === null) occludedSince = sample.now;
      if (sample.now - occludedSince >= occludedTimeoutMs) {
        lost = true;
        return true;
      }
    } else {
      occludedSince = null;
    }

    if (sample.handVisible) {
      lastHandSeenAt = sample.now;
      return false;
    }

    if (sample.now - lastHandSeenAt >= noHandTimeoutMs) {
      lost = true;
      return true;
    }
    return false;
  };
}

const SAMPLE_WIDTH = 32;
const SAMPLE_HEIGHT = 24;
const OCCLUDED_MEAN_LUMA = 18;
const OCCLUDED_MAX_STDDEV = 10;

/**
 * Checks whether the current video frame is uniformly dark (e.g. webcam lens covered).
 * Returns false if 2D canvas sampling is unavailable.
 */
export function createOcclusionSampler() {
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;

  return (video: HTMLVideoElement): boolean => {
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return false;
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.width = SAMPLE_WIDTH;
      canvas.height = SAMPLE_HEIGHT;
      ctx = canvas.getContext("2d", { willReadFrequently: true });
    }
    if (!ctx) return false;
    ctx.drawImage(video, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
    const { data } = ctx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
    const count = SAMPLE_WIDTH * SAMPLE_HEIGHT;
    let sum = 0;
    let sumSq = 0;
    for (let i = 0; i < data.length; i += 4) {
      const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      sum += luma;
      sumSq += luma * luma;
    }
    const mean = sum / count;
    const variance = Math.max(0, sumSq / count - mean * mean);
    return mean < OCCLUDED_MEAN_LUMA && Math.sqrt(variance) < OCCLUDED_MAX_STDDEV;
  };
}
