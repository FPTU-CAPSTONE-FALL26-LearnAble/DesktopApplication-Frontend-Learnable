import { HttpResponse, delay, http } from "msw";
import { testDayHandlers } from "./testDay";

/** Development HTTP fixtures only; protected admission remains a separate signed contract. */
const BASE = "/api/v1";
/** Sign in with this identifier to exercise the forced-password-change account state. */
export const PASSWORD_CHANGE_ACCOUNT = "doi-mat-khau";
/** Refresh tokens the simulator has issued and not yet revoked. Each renewal revokes the one it used. */
const refreshTokens = new Set<string>();
/**
 * The password-change account's current password while it still must change it, and the access tokens issued to it.
 * Like the exam service, those tokens reach only the current user and the change itself, and the change ends them.
 */
const passwordChange = { password: null as string | null, tokens: new Set<string>() };
function issue(mustChangePassword = false) {
  const refreshToken = `mock-refresh-${crypto.randomUUID()}`;
  refreshTokens.add(refreshToken);
  // The simulated protected routes only accept this fixed access token, so renewal reissues it.
  const accessToken = mustChangePassword ? `mock-password-change-${crypto.randomUUID()}` : "mock-jwt-token";
  if (mustChangePassword) passwordChange.tokens.add(accessToken);
  return { mustChangePassword, role: "Student", universityId: "00000000-0000-4000-8000-000000000001", accessToken, refreshToken, accessTokenExpiresAt: new Date(Date.now() + 3600000).toISOString() };
}
/** Whether the simulator has completed the password-change account's required change, until it is reset. */
let passwordChanged = false;
const passwordChangeRequiredRefusal = () => HttpResponse.json({ success: false, message: "Change your password before continuing.", data: null, errors: ["PASSWORD_CHANGE_REQUIRED"] }, { status: 403 });
const refused = (status: 400 | 401 | 404, message: string, errors: string[] | null = null) => HttpResponse.json({ success: false, message, data: null, errors }, { status });
const bearer = (request: Request) => request.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
const studentProfile = { userId: "00000000-0000-4000-8000-000000000002", universityId: "00000000-0000-4000-8000-000000000001", fullName: "Nguyễn Hữu Phước", email: "sv@fpt.edu.vn", role: "Student" };
/** The simulated university's gesture configuration: the desktop's built-in gestures, with thumb up selecting option A. */
const gestureConfiguration = {
  settingId: "00000000-0000-4000-8000-0000000000a1", version: 2, isEnabled: true, preferredHand: "Either",
  confidenceThreshold: 0.7, holdDurationMs: 0, cooldownMs: 1200, requireRelease: false, updatedAt: "2026-11-08T00:00:00+00:00",
  bindings: [
    { bindingId: "00000000-0000-4000-8000-0000000000b1", gestureCode: "CLOSED_FIST", actionCode: "PREVIOUS_ITEM", isEnabled: true },
    { bindingId: "00000000-0000-4000-8000-0000000000b2", gestureCode: "OPEN_PALM", actionCode: "NEXT_ITEM", isEnabled: true },
    { bindingId: "00000000-0000-4000-8000-0000000000b3", gestureCode: "THUMB_UP", actionCode: "TOGGLE_OPTION_A", isEnabled: true },
  ],
};
/** The simulated student's saved preferences, in the exam service's serialization. */
const studentPreferences = { voiceCode: null, speechRate: 1, fontSize: 16, zoomPercent: 100, contrastTheme: "Default", preferredInputMethod: "Keyboard", audioFeedbackEnabled: false };
export const handlers = [
  http.post(`${BASE}/auth/login`, async ({ request }) => {
    await delay(50);
    const body = await request.json() as { identifier?: string; password?: string };
    if (!body.identifier || !body.password) return HttpResponse.json({ success: false, message: "Validation failed", data: null, errors: ["Identifier and password are required"] }, { status: 400 });
    if (body.password === "sai-mat-khau") return HttpResponse.json({ success: false, message: "Invalid email or password", data: null, errors: null }, { status: 401 });
    if (body.identifier === PASSWORD_CHANGE_ACCOUNT && !passwordChanged) {
      // The first password used becomes the account's temporary password; a later sign-in must present it again.
      passwordChange.password ??= body.password;
      if (body.password !== passwordChange.password) return refused(401, "Invalid email or password");
      return HttpResponse.json({ success: true, message: "Login successful", data: issue(true), errors: null });
    }
    return HttpResponse.json({ success: true, message: "Login successful", data: issue(), errors: null });
  }),
  http.post(`${BASE}/auth/refresh-token`, async ({ request }) => {
    const { refreshToken } = await request.json() as { refreshToken?: string };
    if (!refreshToken || !refreshTokens.delete(refreshToken)) return refused(401, "Invalid or expired refresh token");
    return HttpResponse.json({ success: true, message: "Token refreshed successfully", data: issue(), errors: null });
  }),
  http.post(`${BASE}/auth/logout`, async ({ request }) => {
    const { refreshToken } = await request.json() as { refreshToken?: string };
    if (!refreshToken || !refreshTokens.delete(refreshToken)) return refused(404, "Refresh token not found");
    return HttpResponse.json({ success: true, message: "Logout successful", data: null, errors: null });
  }),
  http.get(`${BASE}/auth/me`, ({ request }) => {
    const token = bearer(request);
    const mustChangePassword = passwordChange.tokens.has(token);
    if (token !== "mock-jwt-token" && !mustChangePassword) return new HttpResponse(null, { status: 401 });
    return HttpResponse.json({ success: true, message: "Request processed successfully", errors: null, data: { ...studentProfile, mustChangePassword } });
  }),
  http.post(`${BASE}/auth/change-password`, async ({ request }) => {
    const token = bearer(request);
    if (!passwordChange.tokens.has(token)) return new HttpResponse(null, { status: 401 });
    const body = await request.json() as { currentPassword?: string; newPassword?: string };
    if (!body.newPassword || body.newPassword.length < 8) return refused(400, "Password must contain at least 8 characters, at most 72 UTF-8 bytes, and no control characters.");
    if (body.currentPassword !== passwordChange.password) return refused(400, "Current password is incorrect.", ["CURRENT_PASSWORD_INCORRECT"]);
    if (body.newPassword === body.currentPassword) return refused(400, "New password must differ from the current password.");
    // The change ends every sign-in issued while it was required; the account is ordinary from now on.
    passwordChange.tokens.clear();
    passwordChange.password = null;
    passwordChanged = true;
    return HttpResponse.json({ success: true, message: "Password changed. Sign in again.", data: null, errors: null });
  }),
  // The university's gesture configuration, readable by any signed-in user; the desktop never writes it.
  http.get(`${BASE}/gesture-configurations/current`, ({ request }) => {
    if (bearer(request) !== "mock-jwt-token") return passwordChange.tokens.has(bearer(request)) ? passwordChangeRequiredRefusal() : new HttpResponse(null, { status: 401 });
    return HttpResponse.json({ success: true, message: "Request processed successfully", errors: null, data: gestureConfiguration });
  }),
  // Read-only, like the desktop's use of it: the simulator offers no way to write preferences.
  http.get(`${BASE}/studentprofiles/me/preferences`, ({ request }) => {
    if (bearer(request) !== "mock-jwt-token") return passwordChange.tokens.has(bearer(request)) ? passwordChangeRequiredRefusal() : new HttpResponse(null, { status: 401 });
    return HttpResponse.json({ success: true, message: "Request processed successfully", errors: null, data: studentPreferences });
  }),
  // Every other protected route refuses an account that must change its password.
  http.all(`${BASE}/*`, ({ request }) => {
    if (passwordChange.tokens.has(bearer(request))) return passwordChangeRequiredRefusal();
    return undefined;
  }),
  ...testDayHandlers,
];

/** Returns the simulated password-change account to its required-change state. Tests and the simulator only. */
export function resetPasswordChangeAccount(): void {
  passwordChange.password = null;
  passwordChange.tokens.clear();
  passwordChanged = false;
}
