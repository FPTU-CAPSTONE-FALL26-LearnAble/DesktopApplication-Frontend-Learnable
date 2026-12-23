import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { CircleAlert, CircleCheck } from "lucide-react";
import { ApiFailure } from "@/api/client";
import { PASSWORD_CHANGE_REQUIRED } from "@shared/contracts/auth";
import { signIn, useAuthStore } from "@/features/auth";
import { startFromStudentPreferences } from "@/features/a11y-profile";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/shared/ui/primitives/field";
import { Input } from "@/shared/ui/primitives/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/shared/ui/primitives/input-group";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter } from "../components/TestDayFooter";
import { StatusBanner } from "../components/StatusBanner";
import { FaceSignInPanel } from "../components/FaceSignInPanel";
import { ChangePasswordScreen } from "./ChangePasswordScreen";
import { useTestDayScreen } from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";
import { testDayController } from "../runtime";
import { testDay } from "@/strings";
import { Button } from "@/shared/ui/primitives/button";

const t = testDay.signIn;
const tf = testDay.faceSignIn;
/** Face sign-in is the main way in. A build can leave it out with `VITE_FACE_SIGN_IN=false`. */
const faceSignInEnabled = () => import.meta.env.VITE_FACE_SIGN_IN !== "false";

/** Built per screen, so its messages are in the interface language of the moment. */
const schemaFor = () => z.object({
  email: z.string().trim().min(1, t.errRequired(t.email)),
  password: z.string().min(1, t.errRequired(t.password)),
});
type SignInForm = z.infer<ReturnType<typeof schemaFor>>;

function messageFor(error: unknown): string {
  if (error instanceof ApiFailure) {
    if (error.detail.code === PASSWORD_CHANGE_REQUIRED)
      return t.errPasswordChange;
    if (error.detail.kind === "unauthorized") return t.errInvalid;
    if (error.detail.kind === "forbidden") return t.errStudent;
    if (error.detail.kind === "storage") return t.errStorage;
    if (error.detail.kind === "parse") return t.errResponse;
    if (error.detail.kind === "validation") return t.errValidation;
    if (error.detail.kind === "server" || error.detail.kind === "conflict")
      return t.errServer;
  }
  return t.errNetwork;
}

/**
 * TD-01 Sign in (SCR-02, UC-01). Chỉ đăng nhập — KHÔNG bắt đầu phiên thi (BR-01:
 * đề chỉ về máy ở TD-05). Xong → controller tải ca thi hôm nay, guard đưa sang
 * TD-02. Errors keep email, clear password and focus the error summary once.
 */
export function SignInRoute() {
  // The change-password screen exists only while the sign-in issued for it is held (sign-in or restore reported it).
  const changingPassword = useAuthStore((s) => s.passwordChange !== null);
  return changingPassword ? <ChangePasswordScreen /> : <SignInScreen />;
}

function SignInScreen() {
  const flow = useTestDayState((s) => s);
  const loadFailed = flow.step === "loading" && flow.context.error === "load";
  const passwordChangeRequired = useAuthStore((s) => s.passwordChangeRequired);
  const signInEnded = useAuthStore((s) => s.signInEnded);
  const changeOutcome = useAuthStore((s) => s.passwordChangeOutcome);
  /** Why the previous sign-in ended, explained until the next attempt to sign in. */
  const endedBecause =
    changeOutcome === "expired"
      ? t.errChangeExpired
      : passwordChangeRequired
        ? t.errPasswordChange
        : signInEnded
          ? t.errSignInEnded
          : null;
  const [showPassword, setShowPassword] = useState(false);
  const [faceUnavailable, setFaceUnavailable] = useState(false);
  const [faceSigningIn, setFaceSigningIn] = useState(false);
  // Every student starts with face sign-in, whoever used this computer before. The exception is a sign-in that ended:
  // the Backend refuses a face during an attempt or when the password must change, so the form is open at once.
  const [showPasswordForm, setShowPasswordForm] = useState(endedBecause !== null);
  const errorSummary = useRef<HTMLSpanElement>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const focusEmailOnOpen = useRef(false);

  const faceMode = faceSignInEnabled() && !faceUnavailable;
  const passwordVisible = !faceMode || showPasswordForm;

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<SignInForm>({ resolver: zodResolver(schemaFor()) });

  const emailField = register("email");

  const openPasswordForm = () => {
    focusEmailOnOpen.current = true;
    setShowPasswordForm(true);
    window.setTimeout(() => emailInputRef.current?.focus(), 0);
  };

  useEffect(() => {
    if (passwordVisible && focusEmailOnOpen.current) {
      focusEmailOnOpen.current = false;
      emailInputRef.current?.focus();
    }
  }, [passwordVisible]);

  const mutation = useMutation({
    mutationFn: async (values: SignInForm) => {
      const result = await signIn(values);
      // Read once per sign-in, before any attempt, so the player never changes under the student.
      if (result === "signed-in") {
        await startFromStudentPreferences();
      }
      return result;
    },
    // An account that must change its password stays on this step: the change-password screen takes over.
    onSuccess: (result) => {
      if (result === "signed-in") void testDayController.signedIn();
    },
    onError: () => {
      setValue("password", "");
    },
  });

  const handleFaceSignedIn = async (result: "signed-in" | "password-change-required") => {
    if (result === "signed-in") {
      await startFromStudentPreferences();
      void testDayController.signedIn();
    }
  };

  const handleFaceUnavailable = () => {
    setFaceUnavailable(true);
    openPasswordForm();
  };

  const busy = mutation.isPending || flow.step === "loading" || faceSigningIn;
  const serverError = mutation.isError
    ? messageFor(mutation.error)
    : endedBecause;
  /** A changed password is confirmed, not reported as an error. */
  const confirmation =
    changeOutcome === "changed" && !mutation.isError ? t.passwordChanged : null;
  /** Read with the heading when the screen opens, so the student hears why they are signing in again. */
  const entryNotice = mutation.isError ? null : (endedBecause ?? confirmation);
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

  const lead = faceMode && !passwordVisible ? tf.lead : t.lead;
  const entry = entryNotice
    ? `${t.title}. ${entryNotice} ${lead}`
    : `${t.title}. ${lead}`;
  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry,
    status,
    repeat: serverError
      ? `${serverError} ${t.passwordAgain}`
      : faceMode && !passwordVisible
        ? `${entry} ${tf.notice}`
        : entry,
    urgent: loadFailed,
  });

  const submit = handleSubmit((values) => mutation.mutate(values));

  return (
    <TestDayShell
      step="signIn"
      width="form"
      footer={
        loadFailed ? (
          <TestDayFooter
            action={{
              label: testDay.common.retry,
              onPress: () => void testDayController.retryLoad(),
            }}
          />
        ) : passwordVisible ? (
          <TestDayFooter
            action={{
              label: busy ? t.signingIn : t.action,
              onPress: () => void submit(),
              disabled: busy,
              form: "signin",
            }}
          />
        ) : undefined
      }
    >
      <h1 className="m-0 text-3xl/snug font-semibold outline-none">
        {t.title}
      </h1>
      <section aria-label={t.introLabel} className="flex flex-col gap-5.5">
        <p className="m-0 max-w-225 text-base">{lead}</p>
        {/* Also describes the face button: focus moves there at once, which can cut the heading's speech short. */}
        {faceMode ? (
          <p id="face-sign-in-notice" className="m-0 max-w-225 text-base">
            {tf.notice}
          </p>
        ) : null}
        <p className="m-0 max-w-225 text-base">{t.next}</p>
      </section>

      {loadFailed ? (
        <StatusBanner tone="danger" icon={<CircleAlert />}>
          {testDay.common.errorPrefix} {testDay.common.loadError}
        </StatusBanner>
      ) : null}
      {confirmation && !loadFailed ? (
        <StatusBanner tone="success" icon={<CircleCheck />}>
          <span id="signin-confirmation">{confirmation}</span>
        </StatusBanner>
      ) : null}
      {serverError && !loadFailed ? (
        <StatusBanner tone="danger" icon={<CircleAlert />}>
          <span
            id="signin-server-error"
            ref={errorSummary}
            tabIndex={-1}
            aria-describedby="password-again"
          >
            {testDay.common.errorPrefix} {serverError}
          </span>
        </StatusBanner>
      ) : null}

      {faceMode ? (
        <div className="mx-auto mt-2 flex w-full max-w-[32.5em] flex-col gap-3">
          <FaceSignInPanel
            disabled={mutation.isPending || flow.step === "loading"}
            autoFocusStart={!passwordVisible}
            onUsePassword={openPasswordForm}
            onSignedIn={(result) => void handleFaceSignedIn(result)}
            onSigningInChange={setFaceSigningIn}
            onUnavailable={handleFaceUnavailable}
          />
          {!passwordVisible ? (
            <Button
              type="button"
              variant="outline"
              disabled={faceSigningIn}
              onClick={openPasswordForm}
              className="w-full"
            >
              {tf.usePassword}
            </Button>
          ) : null}
        </div>
      ) : null}

      {passwordVisible ? (
        <form
          id="signin"
          aria-label={t.formLabel}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy) void submit();
          }}
          className="mx-auto mt-4 w-full max-w-[32.5em]"
        >
          <FieldGroup className="gap-4">
            <Field data-invalid={Boolean(errors.email) || undefined}>
              <FieldLabel htmlFor="email" size="exam">
                {t.email}
              </FieldLabel>
              <Input
                id="email"
                size="exam"
                type="text"
                placeholder={t.emailPlaceholder}
                autoComplete="username"
                aria-required="true"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? "email-error" : undefined}
                {...emailField}
                ref={(node) => {
                  emailField.ref(node);
                  emailInputRef.current = node;
                }}
              />
              {errors.email ? (
                <FieldError id="email-error" errors={[errors.email]} />
              ) : null}
            </Field>

            <Field
              data-invalid={
                Boolean(errors.password) || Boolean(serverError) || undefined
              }
            >
              <FieldLabel htmlFor="password" size="exam">
                {t.password}
              </FieldLabel>
              <InputGroup size="exam">
                <InputGroupInput
                  id="password"
                  size="exam"
                  type={showPassword ? "text" : "password"}
                  placeholder={t.passwordPlaceholder}
                  autoComplete="current-password"
                  aria-required="true"
                  aria-invalid={Boolean(errors.password) || Boolean(serverError)}
                  aria-describedby={
                    errors.password
                      ? "password-error"
                      : serverError
                        ? "signin-server-error password-again"
                        : undefined
                  }
                  {...register("password")}
                />
                <InputGroupAddon
                  align="inline-end"
                  className="self-stretch py-0 pr-0 has-[>button]:mr-0"
                >
                  <InputGroupButton
                    variant="ghost"
                    size="sm"
                    className="h-full rounded-none rounded-r-[calc(var(--radius-md)-2px)] border-0 border-l-2 border-l-input-border px-3 text-base font-medium text-foreground"
                    aria-pressed={showPassword}
                    aria-controls="password"
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {t.showPassword}
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
              {errors.password ? (
                <FieldError id="password-error" errors={[errors.password]} />
              ) : serverError ? (
                <FieldDescription id="password-again">
                  {t.passwordAgain}
                </FieldDescription>
              ) : null}
            </Field>
          </FieldGroup>
        </form>
      ) : null}
    </TestDayShell>
  );
}
