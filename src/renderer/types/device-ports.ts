import type { DeviceInfo, CameraProbeResult } from "@shared/domain/devices";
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
    /** Phát âm thử qua loa chỉ định (setSinkId). */
    playTone(deviceId: string): Promise<void>;
    stop(): void;
  };
  announce(message: string, opts?: { assertive?: boolean }): void;
}
