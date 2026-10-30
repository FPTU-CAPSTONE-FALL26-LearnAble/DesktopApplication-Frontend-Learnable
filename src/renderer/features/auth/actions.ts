import { runAuthOperation } from "./sessionQueue";
import { login } from "@/api/auth";
import { tokenStore } from "@/lib/auth/tokenStore";
import { useAuthStore } from "./store/authStore";
export function signIn(values: { email: string; password: string }): Promise<void> {
 return runAuthOperation(async () => {
  const { token, user } = await login(values);
  await tokenStore.set(token);
  useAuthStore.getState().setUser(user);
 });
}

export async function initializeAuth(): Promise<void> {
  await tokenStore.initialize();
  if (await tokenStore.get() === null) useAuthStore.setState({ user: null });
}
