import type { Ports } from "@/types/device-ports";
import { createDebugLogger } from "@/lib/debug";
import { distinctOutputs } from "./audioOutputs";

const log = createDebugLogger("microphone");

/** RMS level (0–1) above which the recording counts as someone speaking; room noise stays well below it. */
export const VOICE_LEVEL = 0.04;
const LEVEL_EVERY_MS = 100;

/** Root-mean-square of one block of time-domain samples (each −1…1). */
export function rms(samples: Float32Array): number {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return samples.length ? Math.sqrt(sum / samples.length) : 0;
}

/**
 * Microphone port for the speaker test: lists `audioinput` devices and records a few seconds with MediaRecorder,
 * watching the level through an AnalyserNode so a silent recording is caught before it is played back.
 */
export function createMicrophonePort(): NonNullable<Ports["microphone"]> {
  let active: { stop: () => void } | null = null;

  return {
    async list() {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = distinctOutputs(devices.filter((device) => device.kind === "audioinput"))
        .map((input) => ({ ...input, label: input.label === "Speaker" ? "Microphone" : input.label }));
      log("list:", inputs.length, "micro:", inputs.map((input) => input.label));
      return inputs;
    },

    async record(deviceId, { ms, onLevel }) {
      active?.stop();
      // The app's own read-aloud must not end up in the recording.
      window.speechSynthesis?.cancel();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: deviceId && deviceId !== "default" ? { deviceId: { exact: deviceId } } : true,
      });
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };

      let peak = 0;
      const meter = setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        const level = rms(samples);
        peak = Math.max(peak, level);
        onLevel?.(Math.min(1, level / (VOICE_LEVEL * 4)));
      }, LEVEL_EVERY_MS);

      return new Promise((resolve, reject) => {
        let timer: ReturnType<typeof setTimeout>;
        const release = () => {
          clearInterval(meter);
          clearTimeout(timer);
          stream.getTracks().forEach((track) => track.stop());
          void context.close().catch(() => {});
          active = null;
        };
        recorder.onstop = () => {
          release();
          const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
          log("record: peak", peak.toFixed(3), "→", blob.size, "byte");
          resolve({ clipUrl: blob.size ? URL.createObjectURL(blob) : "", voiced: peak >= VOICE_LEVEL });
        };
        recorder.onerror = (event) => { release(); reject(event); };
        active = { stop: () => { if (recorder.state !== "inactive") recorder.stop(); } };
        recorder.start();
        timer = setTimeout(() => active?.stop(), ms);
      });
    },

    stop() {
      active?.stop();
    },
  };
}
