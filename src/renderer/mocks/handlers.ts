import { HttpResponse, delay, http } from "msw";
import { testDayHandlers } from "./testDay";

/** Development HTTP fixtures only; protected admission remains a separate signed contract. */
const BASE = "/api/v1";
/** Sign in with this identifier to exercise the forced-password-change account state. */
export const PASSWORD_CHANGE_ACCOUNT = "doi-mat-khau";
export const handlers = [
  http.post(`${BASE}/auth/login`, async ({ request }) => {
    await delay(50);
    const body = await request.json() as { identifier?: string; password?: string };
    if (!body.identifier || !body.password) return HttpResponse.json({ success: false, message: "Validation failed", data: null, errors: ["Identifier and password are required"] }, { status: 400 });
    if (body.password === "sai-mat-khau") return HttpResponse.json({ success: false, message: "Invalid email or password", data: null, errors: null }, { status: 401 });
    const mustChangePassword = body.identifier === PASSWORD_CHANGE_ACCOUNT;
    return HttpResponse.json({ success: true, message: "Login successful", errors: null,
      data: { mustChangePassword, accessToken: "mock-jwt-token", refreshToken: "unused-demo-refresh-token", accessTokenExpiresAt: new Date(Date.now() + 3600000).toISOString(), universityId: "00000000-0000-4000-8000-000000000001", role: "Student" } });
  }),
  http.get(`${BASE}/auth/me`, ({ request }) => {
    if (request.headers.get("Authorization") !== "Bearer mock-jwt-token") return new HttpResponse(null, { status: 401 });
    return HttpResponse.json({ success: true, message: "Request processed successfully", errors: null,
      data: { userId: "00000000-0000-4000-8000-000000000002", universityId: "00000000-0000-4000-8000-000000000001", fullName: "Nguyễn Hữu Phước", email: "sv@fpt.edu.vn", role: "Student", mustChangePassword: false } });
  }),
  ...testDayHandlers,
];
