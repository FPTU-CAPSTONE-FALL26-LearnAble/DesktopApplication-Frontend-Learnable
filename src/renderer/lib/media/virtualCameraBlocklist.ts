/**
 * FR-37 §4.2 — loại camera ẢO khỏi danh sách dò.
 *
 * ⚠️ Chỉ là heuristic theo NHÃN thiết bị — giữ danh sách ở đây (config) để dễ bổ
 * sung khi gặp phần mềm mới. Ai bảo trì danh sách: spec §11 câu 3 (chưa chốt).
 */
import type { DeviceInfo } from "@/features/device-check/machine/types";

/** Mẫu nhãn của camera ảo phổ biến (không phân biệt hoa thường). */
export const VIRTUAL_CAMERA_PATTERNS: readonly RegExp[] = [
  /obs/i,
  /virtual/i,
  /manycam/i,
  /snap\s*camera/i,
  /droidcam/i,
  /xsplit/i,
  /e2esoft/i,
  /\bvcam\b/i,
];

export function isVirtualCamera(label: string): boolean {
  return VIRTUAL_CAMERA_PATTERNS.some((pattern) => pattern.test(label));
}

export function excludeVirtualCameras(devices: DeviceInfo[]): DeviceInfo[] {
  return devices.filter((device) => !isVirtualCamera(device.label));
}
