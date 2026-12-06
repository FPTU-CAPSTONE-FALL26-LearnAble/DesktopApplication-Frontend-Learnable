/** API-01 — POST /auth/login (endpoint duy nhất trùng với learnable-web) */
import { z } from "zod";
import { ApiFailure, request } from "./client";
import { PASSWORD_CHANGE_REQUIRED, currentUserSchema, loginResponseSchema, type LoginResponse } from "@shared/contracts/auth";
import type { User } from "@shared/domain/auth";
const passwordChangeRequired = () => new ApiFailure({ kind: "forbidden", status: 403, code: PASSWORD_CHANGE_REQUIRED });

/**
 * `allowPasswordChange` hands back an issued sign-in whose account must change its password, so the sign-in screen
 * can offer the change; every other caller is refused such a sign-in.
 */
export async function login(body: { identifier: string; password: string }, options: { allowPasswordChange?: boolean } = {}): Promise<LoginResponse> {
  const result = await request("/auth/login", loginResponseSchema, { method: "POST", json: body, envelope: true, token: null });
  if (Date.parse(result.accessTokenExpiresAt) <= Date.now()) throw new ApiFailure({ kind: "unauthorized", status: 401, code: "expired_token" });
  if (result.role !== "Student") throw new ApiFailure({ kind: "forbidden", status: 403 });
  if (result.mustChangePassword && !options.allowPasswordChange) throw passwordChangeRequired();
  return result;
}

export async function currentUser(token: string, universityId?: string): Promise<User> {
  const identity = await request("/auth/me", currentUserSchema, { envelope: true, token });
  if (identity.role !== "Student") throw new ApiFailure({ kind: "forbidden", status: 403 });
  if (identity.mustChangePassword) throw passwordChangeRequired();
  if (universityId !== undefined && identity.universityId !== universityId) throw new ApiFailure({ kind: "parse", status: 200 });
  const userCode = identity.userCode?.trim() || undefined;
  return { id: identity.userId, ...(userCode ? { userCode } : {}), fullName: identity.fullName, email: identity.email, role: "student" };
}

/**
 * POST /auth/change-password with the sign-in issued to an account that must change its password. The token is supplied
 * explicitly, so a refusal never triggers renewal or ends a saved sign-in. Success ends that sign-in on the exam service.
 */
export async function changePassword(token: string, body: { currentPassword: string; newPassword: string }): Promise<void> {
  await request("/auth/change-password", z.unknown(), { method: "POST", json: body, envelope: true, token });
}

/** POST /auth/logout for a refresh token main never held. Best effort: the outcome is not reported. */
export async function revokeRefreshToken(refreshToken: string): Promise<void> {
  await request("/auth/logout", z.unknown(), { method: "POST", json: { refreshToken }, envelope: true, token: null }).catch(() => {});
}
