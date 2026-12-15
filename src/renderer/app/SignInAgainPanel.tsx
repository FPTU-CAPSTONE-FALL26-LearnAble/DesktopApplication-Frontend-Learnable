import { useEffect, useId, useRef, useState } from "react";
import type { LockdownApi, LockdownResult, LockdownState } from "@shared/contracts/lockdown";
import { PASSWORD_CHANGE_REQUIRED } from "@shared/contracts/auth";
import { ApiFailure } from "@/api/client";
import { login } from "@/api/auth";
import { CircleAlert } from "lucide-react";
import { signInAgain as text } from "@/strings";
import { statusToneClass } from "@/lib/accessibility/statusTone";
import { Button } from "@/shared/ui/primitives/button";
import { Input } from "@/shared/ui/primitives/input";
import { cn } from "@/shared/ui/cn";

function loginMessage(error: unknown): string {
  if (error instanceof ApiFailure) {
    if (error.detail.code === PASSWORD_CHANGE_REQUIRED) return text.passwordChange;
    if (error.detail.kind === "unauthorized" || error.detail.kind === "validation") return text.invalid;
    if (error.detail.kind === "forbidden") return text.notStudent;
  }
  return text.unavailable;
}
function resultMessage(result: Extract<LockdownResult, { ok: false }>): string {
  if (result.detail === "other-account") return text.otherAccount;
  if (result.detail === "password-change-required") return text.passwordChange;
  if (result.detail === "not-accepted") return text.notAccepted;
  return text.unavailable;
}

/**
 * The re-sign-in prompt shown inside the lockdown session when the exam service refused to renew the sign-in during an
 * attempt (seam audit 08). It is an ordinary login; main decides whether the new sign-in is the admitted candidate and
 * keeps it only then. The exam, its deadline and the kept answers stay where they are underneath.
 */
const RESTORED_VISIBLE_MS = 10_000;

export function SignInAgainPanel({ state, api = window.learnable?.lockdown }: { state: LockdownState; api?: LockdownApi }) {
  const held = state.phase === "Suspended" && Boolean(state.lockdownId) && state.suspensions.includes("sign-in-refused");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [restored, setRestored] = useState(false);
  const id = useId();
  const region = useRef<HTMLElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  // Focus moves to the prompt once each time the sign-in is refused; its description is the one announcement.
  useEffect(() => { if (held) { setRestored(false); region.current?.focus(); } }, [held]);
  useEffect(() => { if (error) alert.current?.focus(); }, [error]);
  // The confirmation is spoken once; after that it would only be stale text above the exam.
  useEffect(() => {
    if (!restored || held) return;
    const timer = setTimeout(() => setRestored(false), RESTORED_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [restored, held]);
  // Once main keeps the new sign-in the prompt gives way to one spoken confirmation, whether or not main's new state has arrived yet.
  if (restored) return <p role="status" className={cn("border-b border-border px-4 py-3 text-xl", statusToneClass.success)}>{text.restored}</p>;
  if (!held) return null;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!api || !state.lockdownId || busy || !identifier.trim() || !password) return;
    setBusy(true); setError(undefined);
    let failure: string | undefined;
    try {
      const issued = await login({ identifier: identifier.trim(), password });
      const result = await api.resumeSignIn({
        requestId: crypto.randomUUID(), lockdownId: state.lockdownId,
        pair: { accessToken: issued.accessToken, refreshToken: issued.refreshToken, accessTokenExpiresAt: issued.accessTokenExpiresAt },
      });
      if (!result.ok) failure = resultMessage(result);
    } catch (caught) { failure = loginMessage(caught); }
    if (!mounted.current) return;
    setBusy(false);
    setPassword("");
    if (failure) setError(failure); else setRestored(true);
  }

  return <section ref={region} tabIndex={-1} aria-labelledby={`${id}-title`} aria-describedby={`${id}-explain`}
    className={cn("border-b border-border px-4 py-3 text-xl focus:outline focus:outline-2", statusToneClass.warning)}>
    <h2 id={`${id}-title`} className="text-2xl font-medium">{text.title}</h2>
    <p id={`${id}-explain`} className="max-w-prose">{text.explain}</p>
    {error && <p ref={alert} role="alert" tabIndex={-1} className="flex max-w-prose items-start gap-2 text-lg font-semibold">
      <CircleAlert aria-hidden="true" className="mt-1 size-5 shrink-0" /><span>{text.error(error)}</span></p>}
    <form onSubmit={event => void submit(event)} className="mt-2 grid max-w-prose gap-2" noValidate>
      <label htmlFor={`${id}-identifier`} className="text-lg font-medium">{text.identifier}</label>
      <Input id={`${id}-identifier`} size="exam" value={identifier} onChange={event => setIdentifier(event.target.value)} autoComplete="username" required disabled={busy} />
      <label htmlFor={`${id}-password`} className="text-lg font-medium">{text.password}</label>
      <Input id={`${id}-password`} size="exam" type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="current-password" required disabled={busy} />
      <Button type="submit" size="exam" disabled={busy} className="justify-self-start">{busy ? text.busy : text.submit}</Button>
    </form>
  </section>;
}
