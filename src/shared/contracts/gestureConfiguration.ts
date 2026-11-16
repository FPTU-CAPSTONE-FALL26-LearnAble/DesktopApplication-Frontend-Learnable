import { z } from "zod";

/**
 * GET /gesture-configurations/current (any signed-in user). The backend's GestureConfigurationResponseModel is the
 * reference. Only what the desktop honours is read, plus the version, which tells a changed configuration apart;
 * preferred hand and identities are ignored with any unknown field (ADR 0012). Gesture and action codes stay open strings: a code the desktop does not know is reported to the
 * student in the device check, never a reason to refuse the whole configuration.
 */
export const gestureConfigurationSchema = z.object({
  version: z.number().int().min(1).optional(),
  isEnabled: z.boolean(),
  confidenceThreshold: z.number().min(0).max(1),
  holdDurationMs: z.number().int().min(0),
  cooldownMs: z.number().int().min(0),
  requireRelease: z.boolean(),
  bindings: z.array(z.object({ gestureCode: z.string(), actionCode: z.string(), isEnabled: z.boolean() })),
});
export type GestureConfiguration = z.infer<typeof gestureConfigurationSchema>;
