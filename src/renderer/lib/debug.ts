/**
 * Logger gỡ lỗi có prefix namespace để lọc nhanh trong DevTools
 * (vd. lọc "[camera]" / "[device-check]"). Tạm thời cho giai đoạn thử FR-37 —
 * có thể gỡ trước khi mở PR.
 */
export function createDebugLogger(namespace: string) {
  return (...args: unknown[]): void => {
    console.log(`[${namespace}]`, ...args);
  };
}
