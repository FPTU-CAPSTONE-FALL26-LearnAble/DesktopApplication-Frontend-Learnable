import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { CircleAlert } from "lucide-react";
import { ApiFailure, STABLE_ERROR_CODE } from "@/api/client";
import { CURRENT_PASSWORD_INCORRECT } from "@shared/contracts/auth";
import { changePassword, leavePasswordChange } from "@/features/auth";
import { Button } from "@/shared/ui/primitives/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/shared/ui/primitives/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/shared/ui/primitives/input-group";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter } from "../components/TestDayFooter";
import { StatusBanner } from "../components/StatusBanner";
import { useTestDayScreen } from "../hooks/useTestDayScreen";
import { testDay } from "@/strings";

const t = testDay.changePassword;

/** Built per screen, so its messages are in the interface language of the moment. */
const schemaFor = () => z.object({
  currentPassword: z.string().min(1, t.errRequired(t.current)),
  newPassword: z.string().min(1, t.errRequired(t.next)),
  confirmPassword: z.string().min(1, t.errRequired(t.confirm)),
}).refine((values) => values.newPassword === values.confirmPassword, { message: t.errMismatch, path: ["confirmPassword"] });
type ChangePasswordForm = z.infer<ReturnType<typeof schemaFor>>;
const empty: ChangePasswordForm = { currentPassword: "", newPassword: "", confirmPassword: "" };

/** The exam service explains a rejected password only in prose, with no field it belongs to. */
function messageFor(error: unknown): string {
  if (!(error instanceof ApiFailure)) return t.errNetwork;
  const { kind, code, message, errors } = error.detail;
  if (code === CURRENT_PASSWORD_INCORRECT) return t.errCurrent;
  if (kind === "validation") {
    const reasons = [message, ...(errors ?? []).filter((entry) => !STABLE_ERROR_CODE.test(entry))].filter(Boolean);
    return reasons.length ? t.errRejected(reasons.join(" ")) : t.errRejectedUnexplained;
  }
  if (kind === "forbidden") return t.errRefused;
  if (kind === "server" || kind === "conflict" || kind === "parse" || kind === "not_found") return t.errServer;
  return t.errNetwork;
}

const hiddenFields: Record<keyof ChangePasswordForm, boolean> = {
  currentPassword: false,
  newPassword: false,
  confirmPassword: false,
};

/**
 * Change a required password (FR-03). Shown in place of the sign-in form only while the sign-in issued to an account
 * that must change its password is held in memory. Success and an expired sign-in return to the sign-in form, which
 * explains what happened. Rejections are one focused error summary, never attached to a field.
 */
export function ChangePasswordScreen() {
  const errorSummary = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(hiddenFields);
  const { register, handleSubmit, reset, formState: { errors } } = useForm<ChangePasswordForm>({ resolver: zodResolver(schemaFor()), defaultValues: empty });
  const mutation = useMutation({
    mutationFn: (values: ChangePasswordForm) => changePassword({ currentPassword: values.currentPassword, newPassword: values.newPassword }),
    onError: () => {
      reset(empty);
      setVisible(hiddenFields);
    },
  });
  const serverError = mutation.isError ? messageFor(mutation.error) : null;

  useEffect(() => {
    if (serverError) errorSummary.current?.focus();
  }, [serverError, mutation.error]);

  // Leaving the screen discards the held sign-in. The deferred check survives React's development remount.
  useEffect(() => {
    let mounted = true;
    return () => {
      mounted = false;
      queueMicrotask(() => { if (!mounted) leavePasswordChange(); });
    };
  }, []);

  const busy = mutation.isPending;
  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: `${t.title}. ${t.lead}`,
    status: busy ? t.changing : serverError ? t.statusAfterError : t.status,
    repeat: serverError ? `${serverError} ${t.statusAfterError}` : `${t.title}. ${t.lead}`,
  });
  const submit = handleSubmit((values) => mutation.mutate(values));

  const passwordField = (name: keyof ChangePasswordForm, label: string, placeholder: string, autoComplete: string) => {
    const error = errors[name];
    const id = `change-${name}`;
    const shown = visible[name];
    return (
      <Field data-invalid={Boolean(error) || undefined}>
        <FieldLabel htmlFor={id} size="exam">
          {label}
        </FieldLabel>
        <InputGroup size="exam">
          <InputGroupInput
            id={id}
            size="exam"
            type={shown ? "text" : "password"}
            placeholder={placeholder}
            autoComplete={autoComplete}
            aria-required="true"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
            {...register(name)}
          />
          <InputGroupAddon
            align="inline-end"
            className="self-stretch py-0 pr-0 has-[>button]:mr-0"
          >
            <InputGroupButton
              variant="ghost"
              size="sm"
              className="h-full rounded-none rounded-r-[calc(var(--radius-md)-2px)] border-0 border-l-2 border-l-input-border px-3 text-base font-medium text-foreground"
              aria-label={`${testDay.signIn.showPassword}: ${label}`}
              aria-pressed={shown}
              aria-controls={id}
              onClick={() => setVisible((prev) => ({ ...prev, [name]: !prev[name] }))}
            >
              {testDay.signIn.showPassword}
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        {error ? <FieldError id={`${id}-error`} errors={[error]} /> : null}
      </Field>
    );
  };

  return (
    <TestDayShell
      step="signIn"
      width="form"
      footer={
        <TestDayFooter
          action={{ label: busy ? t.changing : t.action, onPress: () => void submit(), disabled: busy, form: "change-password" }}
          secondary={
            <Button type="button" variant="secondary" size="xl" disabled={busy} onClick={leavePasswordChange}>
              {t.back}
            </Button>
          }
        />
      }
    >
      <h1 className="m-0 text-3xl/snug font-semibold outline-none">{t.title}</h1>
      <section aria-label={testDay.common.introLabel}>
        <p className="m-0 max-w-225 text-base">{t.lead}</p>
      </section>

      {serverError ? (
        <StatusBanner tone="danger" icon={<CircleAlert />}>
          <span id="change-password-error" ref={errorSummary} tabIndex={-1} aria-describedby="change-password-again">
            {testDay.common.errorPrefix} {serverError}
          </span>
          <span id="change-password-again" className="sr-only"> {t.statusAfterError}</span>
        </StatusBanner>
      ) : null}

      <form
        id="change-password"
        aria-label={t.formLabel}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) void submit();
        }}
        className="mx-auto mt-4 w-full max-w-[32.5em]"
      >
        <FieldGroup className="gap-4">
          {passwordField("currentPassword", t.current, t.currentPlaceholder, "current-password")}
          {passwordField("newPassword", t.next, t.nextPlaceholder, "new-password")}
          {passwordField("confirmPassword", t.confirm, t.confirmPlaceholder, "new-password")}
        </FieldGroup>
      </form>
    </TestDayShell>
  );
}
