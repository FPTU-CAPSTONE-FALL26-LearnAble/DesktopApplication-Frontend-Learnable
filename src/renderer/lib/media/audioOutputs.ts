import type { Ports } from "@/features/device-check/machine/types";
import { createDebugLogger } from "@/lib/debug";

const log = createDebugLogger("audio");

/**
 * FR-37 §5 — audio output port THẬT. Liệt kê `audiooutput` và phát âm thử qua loa
 * chỉ định bằng `HTMLMediaElement.setSinkId`. Âm thử là một sine ngắn sinh tại chỗ
 * (data URI WAV) nên không cần asset kèm theo.
 */

/** setSinkId thuộc Audio Output Devices API — khai báo tối thiểu cho type. */
type SinkCapableAudio = HTMLAudioElement & {
  setSinkId?: (sinkId: string) => Promise<void>;
};

const TONE_FREQ = 440;
const TONE_SECONDS = 0.6;
const SAMPLE_RATE = 44_100;

/**
 * Sinh WAV PCM 16-bit mono (sine) và trả về `blob:` URL để phát bằng <audio>.
 * Dùng blob: (CSP media-src đã cho phép) thay vì data: — tránh phải nới CSP.
 */
function sineWavBlobUrl(
  freq = TONE_FREQ,
  seconds = TONE_SECONDS,
  sampleRate = SAMPLE_RATE,
): string {
  const frames = Math.floor(seconds * sampleRate);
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
  // Bao biên độ (fade in/out) để không có tiếng "cạch" đầu/cuối.
  for (let i = 0; i < frames; i += 1) {
    const t = i / sampleRate;
    const envelope = Math.min(1, i / 500, (frames - i) / 500);
    const value = Math.sin(2 * Math.PI * freq * t) * envelope * 0.5;
    view.setInt16(44 + i * 2, value * 0x7fff, true);
  }
  return URL.createObjectURL(new Blob([buffer], { type: "audio/wav" }));
}

export function createAudioPort(): Ports["audio"] {
  const toneUri = sineWavBlobUrl();
  let current: HTMLAudioElement | null = null;

  return {
    async list() {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outputs = devices
        .filter((device) => device.kind === "audiooutput")
        .map((device) => ({
          deviceId: device.deviceId,
          label: device.label || "Speaker",
        }));
      log("list:", outputs.length, "loa:", outputs.map((o) => o.label));
      return outputs;
    },

    async playTone(deviceId) {
      current?.pause();
      const audio = new Audio(toneUri) as SinkCapableAudio;
      // "default" / "" là loa hệ thống — không cần (và không nên) setSinkId.
      if (audio.setSinkId && deviceId && deviceId !== "default") {
        try {
          await audio.setSinkId(deviceId);
          log("playTone: setSinkId ok →", deviceId);
        } catch (error) {
          // Không đặt được sink (quyền / id lạ) — phát trên loa mặc định.
          log("playTone: setSinkId lỗi →", error);
        }
      } else {
        log("playTone: loa mặc định (deviceId =", deviceId, ")");
      }
      current = audio;
      try {
        await audio.play();
        log("playTone: đang phát âm thử");
      } catch (error) {
        log("playTone: play() lỗi →", error);
      }
    },

    stop() {
      current?.pause();
      current = null;
    },
  };
}
