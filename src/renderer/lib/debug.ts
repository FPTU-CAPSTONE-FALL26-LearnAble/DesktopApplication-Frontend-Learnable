/**
 * Logger gỡ lỗi có prefix namespace để lọc nhanh trong DevTools
 * (vd. lọc "[camera]" / "[device-check]"). Chỉ ghi khi chạy dev VÀ bật
 * VITE_DEBUG_LOG="true" — bản đóng gói phòng thi không bao giờ ghi log này.
 */
const enabled = import.meta.env.DEV && import.meta.env.VITE_DEBUG_LOG === "true";

export function createDebugLogger(namespace: string) {
  return (...args: unknown[]): void => {
    if (enabled) console.log(`[${namespace}]`, ...args);
  };
}
