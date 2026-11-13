import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { CircleAlert, X } from "lucide-react";
import { ApiFailure } from "@/api/client";
import { PASSWORD_CHANGE_REQUIRED } from "@shared/contracts/auth";
import { signIn, useAuthStore } from "@/features/auth";
import { Input } from "@/shared/ui/primitives/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/shared/ui/primitives/input-group";
import { Label } from "@/shared/ui/primitives/label";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter } from "../components/TestDayFooter";
import { StatusBanner } from "../components/StatusBanner";
import { useTestDayScreen } from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";
import { testDayController } from "../runtime";
import { testDay } from "../strings";

const t = testDay.signIn;

const schema = z.object({
  email: z.string().trim().min(1, t.errRequired(t.email)),
  password: z.string().min(1, t.errRequired("Password")),
});
type SignInForm = z.infer<typeof schema>;

function messageFor(error: unknown): string {
  if (error instanceof ApiFailure) {
    if (error.detail.code === PASSWORD_CHANGE_REQUIRED) return t.errPasswordChange;
    if (error.detail.kind === "unauthorized") return t.errInvalid;
    if (error.detail.kind === "forbidden") return t.errStudent;
    if (error.detail.kind === "storage") return t.errStorage;
    if (error.detail.kind === "parse") return t.errResponse;
    if (error.detail.kind === "validation") return t.errValidation;
    if (error.detail.kind === "server") return t.errServer;
  }
  return t.errNetwork;
}

/**
 * TD-01 Sign in (SCR-02, UC-01). Chỉ đăng nhập — KHÔNG bắt đầu phiên thi (BR-01:
 * đề chỉ về máy ở TD-05). Xong → controller tải ca thi hôm nay, guard đưa sang
 * TD-02. Errors keep email, clear password and focus the error summary once.
 */
export function SignInRoute() {
  const flow = useTestDayState((s) => s);
  const loadFailed = flow.step === "loading" && flow.context.error === "load";
  const passwordChangeRequired = useAuthStore((s) => s.passwordChangeRequired);
  const signInEnded = useAuthStore((s) => s.signInEnded);
  /** Why the previous sign-in ended, explained until the next attempt to sign in. */
  const endedBecause = passwordChangeRequired ? t.errPasswordChange : signInEnded ? t.errSignInEnded : null;
  const [showPassword, setShowPassword] = useState(false);
  const errorSummary = useRef<HTMLSpanElement>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<SignInForm>({ resolver: zodResolver(schema) });

  const mutation = useMutation({
    mutationFn: (values: SignInForm) => signIn(values),
    onSuccess: () => void testDayController.signedIn(),
    onError: () => {
      setValue("password", "");
    },
  });

  const busy = mutation.isPending || flow.step === "loading";
  const serverError = mutation.isError ? messageFor(mutation.error) : endedBecause;
  useEffect(() => {
    // Wait until the error description is rendered before focusing it.
    if (serverError) errorSummary.current?.focus();
  }, [serverError, mutation.error]);
  const status = loadFailed
    ? testDay.common.loadError
    : busy
      ? testDay.common.loading
      : serverError
        ? t.statusAfterError
        : t.status;

  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: endedBecause && !mutation.isError ? `${t.title}. ${endedBecause} ${t.lead}` : `${t.title}. ${t.lead}`,
    status,
    repeat: serverError
      ? `${serverError} ${t.passwordAgain}`
      : `${t.title}. ${t.lead}`,
    urgent: loadFailed,
  });

  const submit = handleSubmit((values) => mutation.mutate(values));

  return (
    <TestDayShell
      step="signIn"
      footer={
        <TestDayFooter
          action={
            loadFailed
              ? {
                  label: testDay.common.retry,
                  onPress: () => void testDayController.retryLoad(),
                }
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
      <h1 className="m-0 text-3xl/snug font-semibold outline-none">
        {t.title}
      </h1>
      <p className="m-0 max-w-225 text-base">{t.lead}</p>
      <p className="m-0 max-w-225 text-base">{t.next}</p>

      {loadFailed ? (
        <StatusBanner
          tone="danger"
          icon={<CircleAlert className="text-destructive" />}
        >
          {testDay.common.errorPrefix} {testDay.common.loadError}
        </StatusBanner>
      ) : null}
      {serverError && !loadFailed ? (
        <StatusBanner
          tone="danger"
          icon={<CircleAlert className="text-destructive" />}
        >
          <span id="signin-server-error" ref={errorSummary} tabIndex={-1} aria-describedby="password-again">{testDay.common.errorPrefix} {serverError}</span>
        </StatusBanner>
      ) : null}

      <form
        id="signin"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) void submit();
        }}
        className="mt-4 flex max-w-[32.5em] flex-col gap-2 text-base"
      >
        {/* Đo bằng em: phóng theo cỡ chữ (nút Accessibility). Hết chỗ thì nhãn
            xuống dòng trên ô nhập thay vì ép ô nhập hẹp lại. */}
        <Field label={t.email} htmlFor="email">
          <Input
            id="email"
            type="text"
            autoComplete="username"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? "email-error" : undefined}
            className="h-[2.5em] text-base md:text-base"
            {...register("email")}
          />
          {errors.email ? (
            <FieldError id="email-error">{errors.email.message}</FieldError>
          ) : null}
        </Field>

        <Field label={t.password} htmlFor="password">
          <InputGroup className="h-[2.5em] text-base">
            <InputGroupInput
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              aria-invalid={Boolean(errors.password) || Boolean(serverError)}
              aria-describedby={
                errors.password
                  ? "password-error"
                  : serverError
                    ? "signin-server-error password-again"
                    : undefined
              }
              className="text-base md:text-base"
              {...register("password")}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                variant="secondary"
                className="h-[2.5em] px-[0.75em] rounded-sm"
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? t.hidePassword : t.showPassword}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          {errors.password ? (
            <FieldError id="password-error">
              {errors.password.message}
            </FieldError>
          ) : serverError ? (
            <p id="password-again" className="m-0 text-base">{t.passwordAgain}</p>
          ) : null}
        </Field>
      </form>
    </TestDayShell>
  );
}

/** Một hàng nhãn + ô nhập; nhãn rộng 8.75em, ô nhập tối thiểu 16em rồi mới xuống dòng. */
function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
      {/* Cao bằng ô nhập (2.5em) để nhãn vẫn thẳng hàng với ô khi có dòng lỗi bên dưới. */}
      <Label
        htmlFor={htmlFor}
        className="min-h-[2.5em] w-[8.75em] text-base font-semibold"
      >
        {label}
      </Label>
      <div className="flex min-w-[16em] flex-1 flex-col gap-1">{children}</div>
    </div>
  );
}

function FieldError({
  id,
  children,
}: {
  id: string;
  children: React.ReactNode;
}) {
  return (
    <p id={id} className="m-0 flex items-center gap-[0.5em] text-base">
      <X
        aria-hidden
        className="size-[1.25em] shrink-0 text-destructive"
        strokeWidth={2.5}
      />
      <span>
        <span className="sr-only">{testDay.common.errorPrefix} </span>
        {children}
      </span>
    </p>
  );
}
