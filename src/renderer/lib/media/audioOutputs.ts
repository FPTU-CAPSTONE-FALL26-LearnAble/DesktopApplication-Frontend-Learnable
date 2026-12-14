import type { Ports } from "@/types/device-ports";
import { createDebugLogger } from "@/lib/debug";
import { deviceCheck } from "@/strings";

const log = createDebugLogger("audio");

/**
 * FR-37 §5 — audio output port THẬT. Liệt kê `audiooutput` và phát âm thử qua loa
 * chỉ định bằng `HTMLMediaElement.setSinkId`. Âm thử là một đoạn hợp âm ngắn (chime)
 * sinh tại chỗ (blob: WAV) nên không cần asset kèm theo.
 */

/** setSinkId thuộc Audio Output Devices API — khai báo tối thiểu cho type. */
type SinkCapableAudio = HTMLAudioElement & {
  setSinkId?: (sinkId: string) => Promise<void>;
};

const SAMPLE_RATE = 44_100;
const TARGET_PEAK = 0.62;

interface ChimeNote {
  readonly freq: number;
  readonly start: number;
  readonly duration: number;
  readonly gain: number;
}

/**
 * Ascending C-major chime (C5 → E5 → G5 → C6) with overlapping sustain so it sounds
 * warm and melodic instead of a flat beep. Total length is 1.2 s — comfortably inside
 * `TONE_GUARD_MS` (1.5 s) in `useDeviceCheck` so the microphone won't mistake it for voice.
 */
const MELODY_NOTES: readonly ChimeNote[] = [
  { freq: 523.25, start: 0.0, duration: 0.55, gain: 0.85 }, // C5
  { freq: 659.25, start: 0.14, duration: 0.55, gain: 0.9 }, // E5
  { freq: 783.99, start: 0.28, duration: 0.6, gain: 0.95 }, // G5
  { freq: 1046.5, start: 0.42, duration: 0.78, gain: 1.0 }, // C6
];

const MELODY_SECONDS = 1.2;

/**
 * Synthesizes a 16-bit mono PCM WAV buffer containing the melodic test chime.
 */
export function buildMelodicChimeWav(
  notes: readonly ChimeNote[] = MELODY_NOTES,
  seconds = MELODY_SECONDS,
  sampleRate = SAMPLE_RATE,
): ArrayBuffer {
  const frames = Math.floor(seconds * sampleRate);
  const samples = new Float32Array(frames);
  let peak = 0;

  for (const note of notes) {
    const startFrame = Math.max(0, Math.floor(note.start * sampleRate));
    const endFrame = Math.min(frames, Math.floor((note.start + note.duration) * sampleRate));
    const omega = 2 * Math.PI * note.freq;

    for (let i = startFrame; i < endFrame; i += 1) {
      const dt = (i - startFrame) / sampleRate;
      const remaining = note.duration - dt;
      // Smooth 10 ms attack and 30 ms release prevent clicks.
      const attack = Math.min(1, dt / 0.01);
      const release = Math.min(1, remaining / 0.03);
      // Fundamental + warm decaying overtones for a soft bell/chime timbre.
      const tone =
        Math.sin(omega * dt) * Math.exp(-dt * 4.2) +
        0.26 * Math.sin(2 * omega * dt) * Math.exp(-dt * 7.5) +
        0.08 * Math.sin(3 * omega * dt) * Math.exp(-dt * 12.0);
      samples[i] += note.gain * attack * release * tone;
      const abs = Math.abs(samples[i]);
      if (abs > peak) peak = abs;
    }
  }

  const buffer = new ArrayBuffer(44 + frames * 2);
  const view = new DataView(buffer);
  const writeText = (offset: number, text: string): void => {
    for (let i = 0; i < text.length; i += 1)
      view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeText(0, "RIFF");
  view.setUint32(4, 36 + frames * 2, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeText(36, "data");
  view.setUint32(40, frames * 2, true);

  const scale = peak > 0 ? TARGET_PEAK / peak : 0;
  for (let i = 0; i < frames; i += 1) {
    view.setInt16(44 + i * 2, Math.round(samples[i] * scale * 0x7fff), true);
  }
  return buffer;
}

/**
 * Trả về `blob:` URL của âm thử melodic để phát bằng `<audio>`.
 * Dùng blob: (CSP media-src đã cho phép) thay vì data: — tránh phải nới CSP.
 */
function melodicChimeBlobUrl(): string {
  return URL.createObjectURL(new Blob([buildMelodicChimeWav()], { type: "audio/wav" }));
}

/**
 * Windows lists each output up to three times: the real device, "Default - …" and "Communications - …". The student
 * hears one entry per device: the system default first (played without setSinkId), named without the prefix, and
 * no copies of it.
 */
/** `unnamed` labels a device Windows gives no name for; an output by default. */
export function distinctOutputs(
  devices: Pick<MediaDeviceInfo, "deviceId" | "label" | "groupId">[],
  unnamed: string = deviceCheck.ui.fallbackNames.speaker,
): { deviceId: string; label: string }[] {
  const plain = (label: string) => label.replace(/^(Default|Communications) - /, "");
  const usable = devices.filter((device) => device.deviceId !== "communications");
  const fallback = usable.find((device) => device.deviceId === "default");
  const ordered = fallback ? [fallback, ...usable.filter((device) => device !== fallback)] : usable;
  const seen = new Set<string>();
  return ordered.flatMap((device) => {
    const key = device.groupId ? `g:${device.groupId}` : `l:${plain(device.label)}`;
    if (device.label && seen.has(key)) return [];
    seen.add(key);
    return [{ deviceId: device.deviceId, label: plain(device.label) || unnamed }];
  });
}

export function createAudioPort(): Ports["audio"] {
  const toneUri = melodicChimeBlobUrl();
  let current: HTMLAudioElement | null = null;

  return {
    async list() {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outputs = distinctOutputs(devices.filter((device) => device.kind === "audiooutput"));
      log("list:", outputs.length, "loa:", outputs.map((o) => o.label));
      return outputs;
    },

    playTone: (deviceId) => play(toneUri, deviceId),

    stop() {
      current?.pause();
      current = null;
    },
  };

  async function play(src: string, deviceId: string): Promise<void> {
    current?.pause();
    const audio = new Audio(src) as SinkCapableAudio;
    // "default" / "" là loa hệ thống — không cần (và không nên) setSinkId.
    if (audio.setSinkId && deviceId && deviceId !== "default") {
      try {
        await audio.setSinkId(deviceId);
        log("playTone: setSinkId ok →", deviceId);
      } catch (error) {
        // Không đặt được sink (quyền / id lạ) — phát trên loa mặc định.
        log("playTone: setSinkId error →", error);
      }
    } else {
      log("playTone: default speaker (deviceId =", deviceId, ")");
    }
    current = audio;
    try {
      await audio.play();
      log("playTone: playing test tone");
    } catch (error) {
      log("playTone: play() error →", error);
    }
  }
}
