// @vitest-environment node
import { expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ request: undefined as undefined | ((w: unknown, p: string, cb: (g: boolean) => void) => void), check: undefined as undefined | ((w: unknown, p: string) => boolean) }));
vi.mock("electron", () => ({ session: { defaultSession: { setPermissionRequestHandler: (h: never) => { session.request = h; }, setPermissionCheckHandler: (h: never) => { session.check = h; } } } }));
import { configurePermissions } from "./permissions";

const ask = (permission: string) => { let granted = false; session.request!({}, permission, g => { granted = g; }); return granted; };
it("grants only the app's media permissions while unrestricted and denies clipboard and notifications", () => {
  configurePermissions(() => undefined);
  expect([ask("media"), ask("speaker-selection"), ask("notifications"), ask("clipboard-read"), ask("clipboard-sanitized-write")]).toEqual([true, true, false, false, false]);
});
it("follows the verified clipboard accommodation while restricted, and always denies notifications", () => {
  let rules: { allowCopy: boolean; allowPaste: boolean } | undefined = { allowCopy: false, allowPaste: false };
  configurePermissions(() => rules);
  expect([ask("clipboard-read"), ask("clipboard-sanitized-write"), ask("notifications"), ask("media")]).toEqual([false, false, false, true]);
  rules = { allowCopy: true, allowPaste: false };
  expect([ask("clipboard-read"), ask("clipboard-sanitized-write")]).toEqual([false, true]);
  rules = { allowCopy: false, allowPaste: true };
  expect([ask("clipboard-read"), session.check!({}, "clipboard-read"), session.check!({}, "notifications")]).toEqual([true, true, false]);
});
