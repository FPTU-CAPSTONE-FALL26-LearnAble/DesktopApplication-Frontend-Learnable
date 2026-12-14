/** What the device reports about the proctoring camera with each heartbeat (backend MonitoringHeartbeatValidator). */
export type MonitoringCameraStatus = "Recording" | "PermissionDenied" | "DeviceUnavailable" | "Stopped" | "Unknown";

export interface MonitoringHeartbeat {
  clientSessionId: string;
  sequenceNumber: number;
  cameraStatus: MonitoringCameraStatus;
}

/** The exam service's reply: when it last saw this attempt, and the highest sequence number it has kept. */
export interface MonitoringHeartbeatResult {
  serverTime: string;
  lastSeenAt: string;
  sequenceNumber: number;
}
