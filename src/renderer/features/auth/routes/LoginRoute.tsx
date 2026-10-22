import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useNavigate } from "react-router";
import { Input } from "@/shared/ui/primitives/input";
import { Label } from "@/shared/ui/primitives/label";
import { Button } from "@/shared/ui/primitives/button";
import { Card } from "@/shared/ui/primitives/card";
import { useRouteAnnouncer } from "@/shared/a11y/useRouteAnnouncer";
import { announce } from "@/shared/a11y/announcer";
import { vi } from "@/shared/strings/vi";
import { ApiFailure } from "@/api/client";
import { useLoginAndStartExam } from "@/features/auth/api/useLogin";

const loginFormSchema = z.object({
  identifier: z.string().trim().min(1, vi.auth.errIdentifierRequired),
  password: z.string().min(1, vi.auth.errPasswordRequired),
});
type LoginForm = z.infer<typeof loginFormSchema>;

/** SCR-01 — FR-01 (desktop): đăng nhập → API-04 → vào /thi/:sessionId */
export function LoginRoute() {
  useRouteAnnouncer(vi.auth.pageTitle, vi.auth.title);
  const navigate = useNavigate();
  const loginMutation = useLoginAndStartExam();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginForm>({ resolver: zodResolver(loginFormSchema) });

  const serverError = loginMutation.isError
    ? loginMutation.error instanceof ApiFailure && loginMutation.error.detail.kind === "unauthorized"
      ? vi.auth.errInvalid
      : vi.auth.errNetwork
    : null;

  const onSubmit = handleSubmit((values) => {
    // Backend nhận credential ở trường `email` — "email hoặc username" là lựa chọn
    // nhập liệu, còn kênh gửi lên API không đổi (API-04).
    loginMutation.mutate(
      { email: values.identifier, password: values.password },
      {
        onSuccess: (session) =>
          navigate(`/thi/${session.sessionId}`, { replace: true, state: { session } }),
        onError: (error) => {
          announce(
            error instanceof ApiFailure && error.detail.kind === "unauthorized"
              ? vi.auth.errInvalid
              : vi.auth.errNetwork,
            { assertive: true },
          );
        },
      },
    );
  });

  return (
    <main id="main" className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center p-6">
      <Card>
        <h1 tabIndex={-1} className="text-[length:var(--text-2xl)] font-bold">
          {vi.auth.title}
        </h1>
        <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <Label htmlFor="identifier">
              {vi.auth.identifier}{" "}
              <span aria-hidden className="text-destructive">
                *
              </span>
            </Label>
            <Input
              id="identifier"
              type="text"
              autoComplete="username"
              placeholder={vi.auth.identifierPlaceholder}
              aria-invalid={Boolean(errors.identifier)}
              aria-describedby={errors.identifier ? "identifier-error" : undefined}
              {...register("identifier")}
            />
            {errors.identifier ? (
              <p id="identifier-error" role="alert" className="text-sm font-medium text-destructive">
                {errors.identifier.message}
              </p>
            ) : null}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="password">
              {vi.auth.password}{" "}
              <span aria-hidden className="text-destructive">
                *
              </span>
            </Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? "password-error" : undefined}
              {...register("password")}
            />
            {errors.password ? (
              <p id="password-error" role="alert" className="text-sm font-medium text-destructive">
                {errors.password.message}
              </p>
            ) : null}
          </div>
          {serverError ? (
            <p role="alert" className="font-medium text-destructive">
              {serverError}
            </p>
          ) : null}
          <Button type="submit" disabled={loginMutation.isPending}>
            {loginMutation.isPending ? vi.auth.submitting : vi.auth.submit}
          </Button>
        </form>
      </Card>
    </main>
  );
}
