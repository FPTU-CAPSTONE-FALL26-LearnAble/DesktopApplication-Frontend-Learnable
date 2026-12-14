import { z } from "zod";

/**
 * GET /studentprofiles/me/preferences (Student role). Not described in the generated Swagger; the backend's
 * StudentPreferencesResponseModel is the reference. Only the preferences the player applies are read; voice and
 * preferred input method have no player equivalent and are ignored with any unknown field (ADR 0012). Contrast is not
 * a safety decision, so a theme the desktop does not know starts the player in its standard theme.
 */
export const studentPreferencesSchema = z.object({
  speechRate: z.number(),
  fontSize: z.number().int(),
  zoomPercent: z.number().int(),
  contrastTheme: z.enum(["Default", "HighContrast", "Light", "Dark"]).catch("Default"),
  audioFeedbackEnabled: z.boolean(),
});
export type StudentPreferences = z.infer<typeof studentPreferencesSchema>;
