/** API-01 — POST /auth/login (endpoint duy nhất trùng với learnable-web) */
import { ApiFailure, request } from "./client";
import { currentUserSchema, loginResponseSchema, type LoginResponse } from "@shared/contracts/auth";
import type { User } from "@shared/domain/auth";
/** Backend code for an account that must change its password before using protected APIs. */
export const PASSWORD_CHANGE_REQUIRED = "PASSWORD_CHANGE_REQUIRED";
const passwordChangeRequired = () => new ApiFailure({ kind: "forbidden", status: 403, code: PASSWORD_CHANGE_REQUIRED });

export async function login(body: { identifier: string; password: string }): Promise<LoginResponse> {
  const result = await request("/auth/login", loginResponseSchema, { method: "POST", json: body, envelope: true, token: null });
  if (Date.parse(result.accessTokenExpiresAt) <= Date.now()) throw new ApiFailure({ kind: "unauthorized", status: 401, code: "expired_token" });
  if (result.role !== "Student") throw new ApiFailure({ kind: "forbidden", status: 403 });
  if (result.mustChangePassword) throw passwordChangeRequired();
  return result;
}

export async function currentUser(token: string, universityId?: string): Promise<User> {
  const identity = await request("/auth/me", currentUserSchema, { envelope: true, token });
  if (identity.role !== "Student") throw new ApiFailure({ kind: "forbidden", status: 403 });
  if (identity.mustChangePassword) throw passwordChangeRequired();
  if (universityId !== undefined && identity.universityId !== universityId) throw new ApiFailure({ kind: "parse", status: 200 });
  return { id: identity.userId, fullName: identity.fullName, email: identity.email, role: "student" };
}
