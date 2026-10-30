import { session } from "electron";
export function configurePermissions(): void {
  // Chỉ cấp camera/mic (giám sát + cử chỉ) và chọn loa ra (FR-37 setSinkId) —
  // mọi quyền khác từ chối.
  const allowed = (permission: string): boolean =>
    permission === "media" || permission === "speaker-selection";
  session.defaultSession.setPermissionRequestHandler(
    (_wc, permission, callback) => {
      callback(allowed(permission));
    },
  );
  // setSinkId kiểm quyền đồng bộ qua check handler (không qua request handler).
  session.defaultSession.setPermissionCheckHandler((_wc, permission) =>
    allowed(permission),
  );

}
