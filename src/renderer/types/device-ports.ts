import type { DeviceInfo, CameraProbeResult, VoiceRecording } from "@shared/domain/devices";
/**
 * Cổng thiết bị mà controller phụ thuộc. Bản thật dùng `navigator.mediaDevices`
 * + PersonDetector; bản test là fake đồng bộ, nên mọi kịch bản là tất định.
 */
export interface Ports {
  camera: {
    /** Đã loại camera ảo (spec §4.2). Thứ tự: mặc định OS trước. */
    list(): Promise<DeviceInfo[]>;
    /**
     * Dò một camera: có ảnh + đúng 1 người + model bàn tay. `gesture: false` (the university disabled gesture input)
     * skips the hand model and reports gestures unavailable.
     */
    probe(deviceId: string, options?: { gesture: boolean }): Promise<CameraProbeResult>;
    /**
     * Mở stream xem trực tiếp cho camera đã đạt (màn `cameraOk`). Tùy chọn: port
     * không có thì UI hiện placeholder. Người gọi PHẢI dừng mọi track khi rời màn.
     */
    openPreview?(deviceId: string): Promise<MediaStream>;
  };
  audio: {
    list(): Promise<DeviceInfo[]>;
    /** Plays the short beep on the given output (setSinkId); resolves when it has finished. */
    playTone(deviceId: string): Promise<void>;
    /** Plays the speaker test melody; resolves when it has finished. Without it the beep is played. */
    playTestSound?(deviceId: string): Promise<void>;
    /** Plays a recording (a `blob:` URL from the microphone) on the given output. */
    playClip?(clipUrl: string, deviceId: string): Promise<void>;
    stop(): void;
  };
  /**
   * Microphone step: record the student's voice, then play it back. Optional: without it the check goes from the
   * camera straight to the test tone, as before.
   */
  microphone?: {
    /** Inputs, the system default first. */
    list(): Promise<DeviceInfo[]>;
    /** Records `ms` milliseconds from the microphone, reporting the level (0–1) as it goes. */
    record(deviceId: string, options: { ms: number; onLevel?: (level: number) => void }): Promise<VoiceRecording>;
    /** Stops a recording in progress and releases the microphone. */
    stop(): void;
  };
  announce(message: string, opts?: { assertive?: boolean }): void;
}
