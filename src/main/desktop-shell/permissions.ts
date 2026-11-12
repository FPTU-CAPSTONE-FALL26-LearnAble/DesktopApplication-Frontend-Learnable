import { session } from "electron";
export interface ClipboardRules { allowCopy: boolean; allowPaste: boolean }
/**
 * Camera/mic (monitoring and gestures) and speaker selection (FR-37 setSinkId) are always granted.
 * Web clipboard access follows the verified policy only while restricted; notifications are never granted.
 */
export function configurePermissions(clipboard: () => ClipboardRules | undefined = () => undefined): void {
  const allowed = (permission: string): boolean => {
    if (permission === "media" || permission === "speaker-selection") return true;
    const rules = clipboard();
    if (permission === "clipboard-sanitized-write") return rules?.allowCopy === true;
    if (permission === "clipboard-read") return rules?.allowPaste === true;
    return false;
  };
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => { callback(allowed(permission)); });
  // setSinkId kiểm quyền đồng bộ qua check handler (không qua request handler).
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => allowed(permission));
}
