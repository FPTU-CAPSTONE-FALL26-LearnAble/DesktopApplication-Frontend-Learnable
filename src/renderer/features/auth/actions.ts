import { runAuthOperation } from "./sessionQueue";
import { currentUser, login } from "@/api/auth";
import { ApiFailure, onAuthenticationRejected, onPasswordChangeRequired } from "@/api/client";
import { tokenStore } from "@/lib/auth/tokenStore";
import { useAuthStore } from "./store/authStore";
export function signIn(values: { email: string; password: string }): Promise<void> {
 return runAuthOperation(async () => {
  useAuthStore.setState({ user: null, passwordChangeRequired: false });
  const result = await login({ identifier: values.email, password: values.password });
  const user = await currentUser(result.accessToken, result.universityId);
  try { await tokenStore.set(result.accessToken); }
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
      if (await tokenStore.get() === rejectedToken) useAuthStore.setState({ user: null });
    } catch { useAuthStore.setState({ user: null }); }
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
