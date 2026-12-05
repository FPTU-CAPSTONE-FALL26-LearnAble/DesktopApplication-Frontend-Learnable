import { request } from "./client";
import { userShortcutListSchema, type UserShortcut } from "@shared/contracts/userShortcuts";

/** Read-only: the signed-in student's own keyboard shortcuts. The student edits them on the web. */
export function readMyShortcuts(signal?: AbortSignal): Promise<UserShortcut[]> {
  return request("/me/shortcuts", userShortcutListSchema, { envelope: true, signal });
}
