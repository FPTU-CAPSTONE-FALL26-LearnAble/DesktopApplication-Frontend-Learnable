import { request } from "./client";
import { gestureConfigurationSchema, type GestureConfiguration } from "@shared/contracts/gestureConfiguration";

/** Read-only: the university's current gesture configuration. */
export function readGestureConfiguration(signal?: AbortSignal): Promise<GestureConfiguration> {
  return request("/gesture-configurations/current", gestureConfigurationSchema, { envelope: true, signal });
}
