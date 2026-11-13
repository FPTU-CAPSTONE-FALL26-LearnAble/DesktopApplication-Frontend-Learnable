import type { SignInPair } from "@shared/contracts/auth";

/** A freshly issued pair around `accessToken`, as the sign-in screen hands it to main. Simulator and tests only. */
export function pairFor(accessToken: string, refreshToken = `${accessToken}-refresh`): SignInPair {
  return { accessToken, refreshToken, accessTokenExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString() };
}
