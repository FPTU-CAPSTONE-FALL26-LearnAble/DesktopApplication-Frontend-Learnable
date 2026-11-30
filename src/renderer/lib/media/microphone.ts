import type { Ports } from "@/types/device-ports";
import { createDebugLogger } from "@/lib/debug";
import { distinctOutputs } from "./audioOutputs";

const log = createDebugLogger("microphone");

/** RMS level (0–1) above which the microphone counts as hearing someone speak; room noise stays well below it. */
export const VOICE_LEVEL = 0.04;
/** How often the level is reported while listening. */
export const LEVEL_EVERY_MS = 100;

/** Root-mean-square of one block of time-domain samples (each −1…1). */
export function rms(samples: Float32Array): number {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return samples.length ? Math.sqrt(sum / samples.length) : 0;
}

/**
 * Microphone port for the device check: lists `audioinput` devices and listens to one live, reporting its level
 * through an AnalyserNode. Nothing is recorded or kept.
 */
export function createMicrophonePort(): NonNullable<Ports["microphone"]> {
  let active: (() => void) | null = null;

  return {
    async list() {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = distinctOutputs(devices.filter((device) => device.kind === "audioinput"))
        .map((input) => ({ ...input, label: input.label === "Speaker" ? "Microphone" : input.label }));
      log("list:", inputs.length, "micro:", inputs.map((input) => input.label));
      return inputs;
    },

    async listen(deviceId, onLevel) {
      active?.();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: deviceId && deviceId !== "default" ? { deviceId: { exact: deviceId } } : true,
      });
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const meter = setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        const level = rms(samples);
        onLevel(Math.min(1, level / (VOICE_LEVEL * 4)), level >= VOICE_LEVEL);
      }, LEVEL_EVERY_MS);
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        clearInterval(meter);
        stream.getTracks().forEach((track) => track.stop());
        void context.close().catch(() => {});
        if (active === release) active = null;
      };
      active = release;
      log("listen:", deviceId);
      return release;
    },

    stop() {
      active?.();
    },
  };
}
