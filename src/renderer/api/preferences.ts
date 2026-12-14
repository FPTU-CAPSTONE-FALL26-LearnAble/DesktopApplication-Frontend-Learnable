import { request } from "./client";
import { studentPreferencesSchema, type StudentPreferences } from "@shared/contracts/preferences";

/** Read-only: the desktop never writes student preferences. */
export function readStudentPreferences(signal?: AbortSignal): Promise<StudentPreferences> {
  return request("/studentprofiles/me/preferences", studentPreferencesSchema, { envelope: true, signal });
}
