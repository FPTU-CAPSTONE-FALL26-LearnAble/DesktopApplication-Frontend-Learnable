import { runAuthOperation } from "./sessionQueue";
import { changePassword as sendPasswordChange, confirmFace, currentUser, login, revokeRefreshToken } from "@/api/auth";
import { ApiFailure, onAuthenticationRejected, onPasswordChangeRequired } from "@/api/client";
import { tokenStore } from "@/lib/auth/tokenStore";
import { PASSWORD_CHANGE_REQUIRED, type LoginResponse } from "@shared/contracts/auth";
import { useAuthStore } from "./store/authStore";
const signInNotices = { passwordChangeRequired: false, signInEnded: false, passwordChange: null, passwordChangeOutcome: null } as const;

async function completeSignIn(result: LoginResponse): Promise<"signed-in" | "password-change-required"> {
  if (result.mustChangePassword) {
    useAuthStore.setState({ passwordChange: { accessToken: result.accessToken, refreshToken: result.refreshToken } });
    return "password-change-required";
  }
  const user = await currentUser(result.accessToken, result.universityId);
  // Main keeps the refresh token from here on; the exam window only ever reads access tokens back.
  try { await tokenStore.set({ accessToken: result.accessToken, refreshToken: result.refreshToken, accessTokenExpiresAt: result.accessTokenExpiresAt }); }
  catch { throw new ApiFailure({ kind: "storage" }); }
  useAuthStore.getState().setUser(user);
  return "signed-in";
}

/**
 * Signs in and saves the sign-in. An account that must change its password is not signed in: its issued sign-in is
 * kept in memory for the change-password screen and nothing is saved.
 */
export function signIn(values: { email: string; password: string }): Promise<"signed-in" | "password-change-required"> {
  return runAuthOperation(async () => {
    useAuthStore.setState({ user: null, ...signInNotices });
    const result = await login({ identifier: values.email, password: values.password }, { allowPasswordChange: true });
    return completeSignIn(result);
  });
}

/**
 * Confirms a matched face sign-in ticket and saves the resulting session using the exact same
 * post-login checks and storage flow as password sign-in.
 */
export function signInWithFace(ticket: string): Promise<"signed-in" | "password-change-required"> {
  return runAuthOperation(async () => {
    useAuthStore.setState({ user: null, ...signInNotices });
    const result = await confirmFace(ticket, { allowPasswordChange: true });
    return completeSignIn(result);
  });
}

/**
 * Changes the password with the sign-in held for the change-password screen. Success and an expired sign-in both end
 * the screen and return to sign-in with an explanation; any other refusal is thrown for the screen to show.
 */
export function changePassword(values: { currentPassword: string; newPassword: string }): Promise<void> {
  return runAuthOperation(async () => {
    const held = useAuthStore.getState().passwordChange;
    if (held === null) { useAuthStore.setState({ passwordChangeOutcome: "expired" }); return; }
    try { await sendPasswordChange(held.accessToken, values); }
    catch (error) {
      if (error instanceof ApiFailure && error.detail.kind === "unauthorized") {
        discardHeldSignIn("expired");
        return;
      }
      throw error;
    }
    // The exam service ended this sign-in; the student signs in again with the new password.
    discardHeldSignIn("changed");
  });
}

/** Leaves the change-password screen, discarding the sign-in held for it. */
export function leavePasswordChange(): void {
  void runAuthOperation(async () => discardHeldSignIn());
}

/** Forgets the held sign-in and, so no refresh token is left valid behind it (ADR 0013), revokes its refresh token. */
function discardHeldSignIn(outcome?: "changed" | "expired"): void {
  const held = useAuthStore.getState().passwordChange;
  useAuthStore.setState({ passwordChange: null, ...(outcome ? { passwordChangeOutcome: outcome } : {}) });
  if (held?.refreshToken) void revokeRefreshToken(held.refreshToken);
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
      // The restored sign-in still works for the change itself: move it out of the vault into memory for that screen.
      if (error.detail.kind === "forbidden" && error.detail.code === PASSWORD_CHANGE_REQUIRED) useAuthStore.setState({ passwordChange: { accessToken: token } });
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
