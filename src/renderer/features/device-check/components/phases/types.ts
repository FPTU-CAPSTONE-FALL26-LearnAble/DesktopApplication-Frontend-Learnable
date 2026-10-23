import type { useDeviceCheck } from "../../hooks/useDeviceCheck";

/** API của hook mà mỗi màn phase nhận vào. */
export type DeviceCheckApi = ReturnType<typeof useDeviceCheck>;
