/** API-01 — POST /auth/login (endpoint duy nhất trùng với learnable-web) */
import { request } from "./client";
import { loginResponseSchema, type LoginResponse } from "@shared/contracts/auth";
export function login(body: { email: string; password: string }): Promise<LoginResponse> {
  return request("/auth/login", loginResponseSchema, { method: "POST", json: body });
}
