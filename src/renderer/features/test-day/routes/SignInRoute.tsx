import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { CircleAlert, Eye, EyeOff, X } from "lucide-react";
import { login } from "@/api/auth";
import { ApiFailure } from "@/api/client";
import { tokenStore } from "@/lib/auth/tokenStore";
import { useAuthStore } from "@/features/auth/store/authStore";
import { announce } from "@/shared/a11y/announcer";
import { Button } from "@/shared/ui/primitives/button";
import { Input } from "@/shared/ui/primitives/input";
import { Label } from "@/shared/ui/primitives/label";
import { cn } from "@/shared/ui/cn";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter } from "../components/TestDayFooter";
import { StatusBanner } from "../components/StatusBanner";
import { useTestDayScreen } from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";
import { testDayController } from "../runtime";
import { testDay } from "../strings";

const t = testDay.signIn;

const schema = z.object({
  email: z.string().trim().min(1, t.errRequired("Email")),
  password: z.string().min(1, t.errRequired("Password")),
});
type SignInForm = z.infer<typeof schema>;

function messageFor(error: unknown): string {
  if (error instanceof ApiFailure) {
    if (error.detail.kind === "unauthorized") return t.errInvalid;
    if (error.detail.kind === "server" && error.detail.status === 403) return t.errDeactivated;
  }
  return t.errNetwork;
}

/**
 * TD-01 Sign in (SCR-02, UC-01). Chỉ đăng nhập — KHÔNG bắt đầu phiên thi (BR-01:
 * đề chỉ về máy ở TD-05). Xong → controller tải ca thi hôm nay, guard đưa sang
 * TD-02. Lỗi: giữ email, xóa mật khẩu, focus ô mật khẩu (spec TD-01).
 */
export function SignInRoute() {
  const setUser = useAuthStore((s) => s.setUser);
  const flow = useTestDayState((s) => s);
  const loadFailed = flow.step === "loading" && flow.context.error === "load";
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    setFocus,
    formState: { errors },
  } = useForm<SignInForm>({ resolver: zodResolver(schema) });

  const mutation = useMutation({
    mutationFn: async (values: SignInForm) => {
      const { token, user } = await login({ email: values.email, password: values.password });
      tokenStore.set(token);
      setUser(user);
    },
    onSuccess: () => void testDayController.signedIn(),
    onError: (error) => {
      setValue("password", "");
      setFocus("password");
      announce(`${testDay.common.errorPrefix} ${messageFor(error)} ${t.passwordAgain}`, {
        assertive: true,
      });
    },
  });

  const busy = mutation.isPending || flow.step === "loading";
  const serverError = mutation.isError ? messageFor(mutation.error) : null;
  const status = loadFailed
    ? testDay.common.loadError
    : busy
      ? testDay.common.loading
      : serverError
        ? t.statusAfterError
        : t.status;

  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: `${t.title}. ${t.lead}`,
    status,
    repeat: serverError ? `${serverError} ${t.passwordAgain}` : `${t.title}. ${t.lead}`,
    urgent: loadFailed,
  });

  const submit = handleSubmit((values) => mutation.mutate(values), (invalid) => {
    const first = invalid.email?.message ?? invalid.password?.message;
    if (first) announce(`${testDay.common.errorPrefix} ${first}`, { assertive: true });
  });

  return (
    <TestDayShell
      step="signIn"
      footer={
        <TestDayFooter
          status={status}
          action={
            loadFailed
              ? { label: testDay.common.retry, onPress: () => void testDayController.retryLoad() }
              : {
                  label: busy ? t.signingIn : t.action,
                  onPress: () => void submit(),
                  disabled: busy,
                  form: "signin",
                }
          }
        />
      }
    >
      <h1 className="m-0 text-4xl/snug font-semibold outline-none">{t.title}</h1>
      <p className="m-0 max-w-225 text-xl">{t.lead}</p>
      <p className="m-0 max-w-225 text-xl">{t.next}</p>

      {loadFailed ? (
        <StatusBanner tone="danger" icon={<CircleAlert className="text-destructive" />}>
          {testDay.common.errorPrefix} {testDay.common.loadError}
        </StatusBanner>
      ) : null}
      {serverError && !loadFailed ? (
        <StatusBanner tone="danger" icon={<CircleAlert className="text-destructive" />}>
          {testDay.common.errorPrefix} {serverError}
        </StatusBanner>
      ) : null}

      <form
        id="signin"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) void submit();
        }}
        className="mt-2 grid max-w-160 grid-cols-[8.75rem_minmax(0,1fr)] items-center gap-x-5 gap-y-4"
      >
        <Label htmlFor="email" className="text-lg font-semibold">
          {t.email}
        </Label>
        <Input
          id="email"
          type="email"
          autoComplete="username"
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? "email-error" : undefined}
          className="h-15 text-xl md:text-xl"
          {...register("email")}
        />
        {errors.email ? <FieldError id="email-error">{errors.email.message}</FieldError> : null}

        <Label htmlFor="password" className="text-lg font-semibold">
          {t.password}
        </Label>
        <div className="flex gap-2.5">
          <Input
            id="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            aria-invalid={Boolean(errors.password) || Boolean(serverError)}
            aria-describedby={
              errors.password ? "password-error" : serverError ? "password-again" : undefined
            }
            className={cn("h-15 min-w-0 flex-1 text-xl md:text-xl", serverError && "border-destructive")}
            {...register("password")}
          />
          <Button
            type="button"
            variant="secondary"
            size="icon-xl"
            aria-pressed={showPassword}
            aria-label={showPassword ? t.hidePassword : t.showPassword}
            onClick={() => setShowPassword((v) => !v)}
            className="size-15 border border-foreground/40"
          >
            {showPassword ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
          </Button>
        </div>
        {errors.password ? (
          <FieldError id="password-error">{errors.password.message}</FieldError>
        ) : serverError ? (
          <FieldError id="password-again">{t.passwordAgain}</FieldError>
        ) : null}
      </form>
    </TestDayShell>
  );
}

function FieldError({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} className="col-start-2 m-0 flex items-center gap-2 text-lg">
      <X aria-hidden className="size-5 shrink-0 text-destructive" strokeWidth={2.5} />
      <span>
        <span className="sr-only">{testDay.common.errorPrefix} </span>
        {children}
      </span>
    </p>
  );
}
