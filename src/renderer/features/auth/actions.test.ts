import { beforeEach, describe, expect, it, vi } from "vitest";
import { signIn, initializeAuth } from "./actions";
import { useAuthStore } from "./store/authStore";

const registered = vi.hoisted(() => ({ passwordChange: undefined as ((token: string) => void) | undefined }));
const mocked = vi.hoisted(() => ({
  login: vi.fn(),
  currentUser: vi.fn(),
  tokens: { initialize: vi.fn(async () => {}), get: vi.fn(async (): Promise<string | null> => null), set: vi.fn(async (_pair: unknown) => {}), clear: vi.fn(async () => {}) },
}));
vi.mock("@/api/auth", () => ({ login: mocked.login, currentUser: mocked.currentUser }));
vi.mock("@/api/client", async (original) => ({ ...(await original<typeof import("@/api/client")>()), onPasswordChangeRequired: (handler: (token: string) => void) => { registered.passwordChange = handler; }, onAuthenticationRejected: vi.fn() }));
vi.mock("@/lib/auth/tokenStore", () => ({ tokenStore: mocked.tokens }));
const issued = { accessToken: "test-token", refreshToken: "test-refresh", accessTokenExpiresAt: "2099-01-01T00:00:00Z", universityId: "u", role: "Student", mustChangePassword: false };
const user = { id: "student", fullName: "Student", email: "s@example.com", role: "student" as const };
beforeEach(() => { vi.clearAllMocks(); useAuthStore.setState({ user: null }); mocked.login.mockResolvedValue(issued); mocked.currentUser.mockResolvedValue(user); });

describe("authentication persistence ordering", () => {
  it("validates current identity before writing a token or publishing a user", async () => {
    mocked.currentUser.mockRejectedValueOnce(new Error("identity rejected"));
    await expect(signIn({ email: user.email, password: "test" })).rejects.toThrow("identity rejected");
    expect(mocked.tokens.set).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user).toBeNull();
  });
  it("publishes the user only after the secure write resolves", async () => {
    let finish!: () => void;
    mocked.tokens.set.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    const pending = signIn({ email: user.email, password: "test" });
    await vi.waitFor(() => expect(mocked.tokens.set).toHaveBeenCalledWith({ accessToken: "test-token", refreshToken: "test-refresh", accessTokenExpiresAt: "2099-01-01T00:00:00Z" }));
    expect(useAuthStore.getState().user).toBeNull();
    finish(); await pending;
    expect(useAuthStore.getState().user).toEqual(user);
  });
  it("does not authenticate if secure persistence fails", async () => {
    mocked.tokens.set.mockRejectedValueOnce(new Error("write failed"));
    await expect(signIn({ email: user.email, password: "test" })).rejects.toMatchObject({ detail: { kind: "storage" } });
    expect(useAuthStore.getState().user).toBeNull();
  });
  it("waits for clear before completing logout and keeps user state on failure", async () => {
    useAuthStore.setState({ user });
    let finish!: () => void;
    mocked.tokens.clear.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    const pending = useAuthStore.getState().logout();
    await vi.waitFor(() => expect(mocked.tokens.clear).toHaveBeenCalled());
    expect(useAuthStore.getState().user).toEqual(user);
    finish(); await pending;
    expect(useAuthStore.getState().user).toBeNull();
    useAuthStore.setState({ user });
    mocked.tokens.clear.mockRejectedValueOnce(new Error("clear failed"));
    await expect(useAuthStore.getState().logout()).rejects.toThrow("clear failed");
    expect(useAuthStore.getState().user).toEqual(user);
  });
  it("queues logout behind an in-flight login so its token cannot resurrect", async () => {
    let finish!: (value: { accessToken: string }) => void;
    mocked.login.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const login = signIn({ email: user.email, password: "test" });
    const logout = useAuthStore.getState().logout();
    await vi.waitFor(() => expect(mocked.login).toHaveBeenCalled());
    expect(mocked.tokens.clear).not.toHaveBeenCalled();
    finish({ accessToken: "test-token" });
    await Promise.all([login, logout]);
    expect(mocked.tokens.set.mock.invocationCallOrder[0]).toBeLessThan(mocked.tokens.clear.mock.invocationCallOrder[0]);
    expect(useAuthStore.getState().user).toBeNull();
  });
  it("finishes startup token initialization before trusting persisted user metadata", async () => {
    useAuthStore.setState({ user });
    let finish!: () => void;
    mocked.tokens.initialize.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    const pending = initializeAuth();
    expect(mocked.tokens.get).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(mocked.tokens.initialize).toHaveBeenCalled());
    finish(); await pending;
    expect(useAuthStore.getState().user).toBeNull();
  });
});

describe("saved sign-in belongs to an account that must change its password", () => {
  it("clears the saved sign-in at startup and holds it in memory for the change-password screen", async () => {
    const { ApiFailure } = await import("@/api/client");
    const { PASSWORD_CHANGE_REQUIRED } = await import("@shared/contracts/auth");
    useAuthStore.setState({ user: null, passwordChange: null });
    mocked.tokens.get.mockResolvedValueOnce("saved-token");
    mocked.currentUser.mockRejectedValueOnce(new ApiFailure({ kind: "forbidden", status: 403, code: PASSWORD_CHANGE_REQUIRED }));
    await initializeAuth();
    expect(mocked.tokens.clear).toHaveBeenCalled();
    expect(useAuthStore.getState()).toMatchObject({ user: null, passwordChange: { accessToken: "saved-token" } });
  });
  it("does not offer a password change for any other refused saved sign-in", async () => {
    const { ApiFailure } = await import("@/api/client");
    useAuthStore.setState({ user: null, passwordChange: null });
    mocked.tokens.get.mockResolvedValueOnce("saved-token");
    mocked.currentUser.mockRejectedValueOnce(new ApiFailure({ kind: "forbidden", status: 403 }));
    await initializeAuth();
    expect(useAuthStore.getState().passwordChange).toBeNull();
  });
});

describe("server requires a password change after sign-in", () => {
  const handler = () => registered.passwordChange!;
  it("clears the saved sign-in and flags the account so the sign-in screen can explain", async () => {
    useAuthStore.setState({ user });
    mocked.tokens.get.mockResolvedValueOnce("stored-token");
    handler()("stored-token");
    await vi.waitFor(() => expect(useAuthStore.getState().user).toBeNull());
    expect(mocked.tokens.clear).toHaveBeenCalled();
    expect(useAuthStore.getState().passwordChangeRequired).toBe(true);
  });
  it("ignores a stale token and resets the flag on the next sign-in attempt", async () => {
    useAuthStore.setState({ user });
    mocked.tokens.get.mockResolvedValueOnce("newer-token");
    handler()("old-token");
    await vi.waitFor(() => expect(mocked.tokens.get).toHaveBeenCalled());
    await Promise.resolve();
    expect(useAuthStore.getState().user).toEqual(user);
    useAuthStore.setState({ passwordChangeRequired: true });
    await signIn({ email: user.email, password: "test" });
    expect(useAuthStore.getState().passwordChangeRequired).toBe(false);
  });
});
