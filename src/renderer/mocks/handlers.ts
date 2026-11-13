import { HttpResponse, delay, http } from "msw";
import { testDayHandlers } from "./testDay";

/** Development HTTP fixtures only; protected admission remains a separate signed contract. */
const BASE = "/api/v1";
/** Sign in with this identifier to exercise the forced-password-change account state. */
export const PASSWORD_CHANGE_ACCOUNT = "doi-mat-khau";
/** Refresh tokens the simulator has issued and not yet revoked. Each renewal revokes the one it used. */
const refreshTokens = new Set<string>();
function issue(mustChangePassword = false) {
  const refreshToken = `mock-refresh-${crypto.randomUUID()}`;
  refreshTokens.add(refreshToken);
  // The simulated protected routes only accept this fixed access token, so renewal reissues it.
  return { mustChangePassword, role: "Student", universityId: "00000000-0000-4000-8000-000000000001", accessToken: "mock-jwt-token", refreshToken, accessTokenExpiresAt: new Date(Date.now() + 3600000).toISOString() };
}
const refused = (status: 401 | 404, message: string) => HttpResponse.json({ success: false, message, data: null, errors: null }, { status });
export const handlers = [
  http.post(`${BASE}/auth/login`, async ({ request }) => {
    await delay(50);
    const body = await request.json() as { identifier?: string; password?: string };
    if (!body.identifier || !body.password) return HttpResponse.json({ success: false, message: "Validation failed", data: null, errors: ["Identifier and password are required"] }, { status: 400 });
    if (body.password === "sai-mat-khau") return HttpResponse.json({ success: false, message: "Invalid email or password", data: null, errors: null }, { status: 401 });
    return HttpResponse.json({ success: true, message: "Login successful", data: issue(body.identifier === PASSWORD_CHANGE_ACCOUNT), errors: null });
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
    if (request.headers.get("Authorization") !== "Bearer mock-jwt-token") return new HttpResponse(null, { status: 401 });
    return HttpResponse.json({ success: true, message: "Request processed successfully", errors: null,
      data: { userId: "00000000-0000-4000-8000-000000000002", universityId: "00000000-0000-4000-8000-000000000001", fullName: "Nguyễn Hữu Phước", email: "sv@fpt.edu.vn", role: "Student", mustChangePassword: false } });
  }),
  ...testDayHandlers,
];
