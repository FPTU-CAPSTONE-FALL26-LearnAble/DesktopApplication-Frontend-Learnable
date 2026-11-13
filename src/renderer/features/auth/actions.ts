import { runAuthOperation } from "./sessionQueue";
import { currentUser, login } from "@/api/auth";
import { ApiFailure, onAuthenticationRejected, onPasswordChangeRequired } from "@/api/client";
import { tokenStore } from "@/lib/auth/tokenStore";
import { useAuthStore } from "./store/authStore";
export function signIn(values: { email: string; password: string }): Promise<void> {
 return runAuthOperation(async () => {
  useAuthStore.setState({ user: null, passwordChangeRequired: false, signInEnded: false });
  const result = await login({ identifier: values.email, password: values.password });
  const user = await currentUser(result.accessToken, result.universityId);
  // Main keeps the refresh token from here on; the exam window only ever reads access tokens back.
  try { await tokenStore.set({ accessToken: result.accessToken, refreshToken: result.refreshToken, accessTokenExpiresAt: result.accessTokenExpiresAt }); }
  catch { throw new ApiFailure({ kind: "storage" }); }
  useAuthStore.getState().setUser(user);
 });
}

export function clearSavedSignIn(): Promise<void> {
  return runAuthOperation(async () => {
    await tokenStore.clear();
    useAuthStore.setState({ user: null });
  });
}

export function initializeAuth(): Promise<void> {
  return runAuthOperation(async () => {
    useAuthStore.setState({ user: null });
    await tokenStore.initialize();
    const token = await tokenStore.get();
    if (token === null) return;
    try { useAuthStore.getState().setUser(await currentUser(token)); }
    catch (error) {
      if (!(error instanceof ApiFailure)) throw error;
      if (error.detail.kind === "unauthorized" || error.detail.kind === "forbidden" || error.detail.kind === "parse") await tokenStore.clear();
    }
  });
}

onAuthenticationRejected((rejectedToken) => {
  // An old in-flight request must not invalidate a subsequent successful sign-in.
  void runAuthOperation(async () => {
    try {
      // Main may already have ended the session (renewal refused), in which case nothing is stored any more.
      const current = await tokenStore.get();
      // Outside an attempt this is the only way a refused renewal reaches the exam window: say why it ended.
      if (current === null || current === rejectedToken) useAuthStore.setState({ user: null, signInEnded: true });
    } catch { useAuthStore.setState({ user: null, signInEnded: true }); }
  });
});

onPasswordChangeRequired((refusedToken) => {
  // Protected APIs reject this account now: end the saved sign-in so entry stays blocked until a fresh sign-in.
  void runAuthOperation(async () => {
    try {
      if (await tokenStore.get() !== refusedToken) return;
      await tokenStore.clear();
    } catch { /* Still block entry below. */ }
    useAuthStore.setState({ user: null, passwordChangeRequired: true });
  });
});
