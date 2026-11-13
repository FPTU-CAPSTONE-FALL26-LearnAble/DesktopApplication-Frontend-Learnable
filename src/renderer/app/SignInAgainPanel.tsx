import { useEffect, useId, useRef, useState } from "react";
import type { LockdownApi, LockdownResult, LockdownState } from "@shared/contracts/lockdown";
import { PASSWORD_CHANGE_REQUIRED } from "@shared/contracts/auth";
import { ApiFailure } from "@/api/client";
import { login } from "@/api/auth";
import { CircleAlert } from "lucide-react";

const text = {
  title: "Sign in again to continue",
  explain: "The exam service ended your sign-in, so answering is paused. Your answers are kept on this computer and will be sent once you sign in again. The exam clock keeps running to the original deadline. Sign in with the same account you used to start this exam; you stay in this exam.",
  identifier: "Email or student code",
  password: "Password",
  submit: "Sign in and continue",
  busy: "Signing in…",
  restored: "You are signed in again. Answering resumes and your kept answers are being sent.",
  otherAccount: "That is a different account. Sign in with the same account you used to start this exam.",
  passwordChange: "This account needs a new password before it can continue the exam. Ask your lecturer for help.",
  invalid: "Incorrect email, student code or password. Please try again.",
  notStudent: "This exam needs a student account. Sign in with the same account you used to start this exam.",
  notAccepted: "The exam service did not accept that sign-in. Please try again.",
  unavailable: "Your sign-in could not be checked. Check the connection and try again.",
};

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
  if (restored) return <p role="status" className="border-b border-emerald-700 bg-emerald-50 px-4 py-3 text-xl text-slate-950">{text.restored}</p>;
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
    className="border-b border-amber-600 bg-amber-50 px-4 py-3 text-xl text-slate-950 focus:outline focus:outline-2">
    <h2 id={`${id}-title`} className="text-2xl font-medium">{text.title}</h2>
    <p id={`${id}-explain`} className="max-w-prose">{text.explain}</p>
    {error && <p ref={alert} role="alert" tabIndex={-1} className="flex max-w-prose items-start gap-2 text-lg text-red-800">
      <CircleAlert aria-hidden="true" className="mt-1 size-5 shrink-0" /><span>Error: {error}</span></p>}
    <form onSubmit={event => void submit(event)} className="mt-2 grid max-w-prose gap-2" noValidate>
      <label htmlFor={`${id}-identifier`} className="text-lg font-medium">{text.identifier}</label>
      <input id={`${id}-identifier`} value={identifier} onChange={event => setIdentifier(event.target.value)} autoComplete="username" required disabled={busy}
        className="min-h-10 rounded border border-current bg-white px-2" />
      <label htmlFor={`${id}-password`} className="text-lg font-medium">{text.password}</label>
      <input id={`${id}-password`} type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="current-password" required disabled={busy}
        className="min-h-10 rounded border border-current bg-white px-2" />
      <button type="submit" disabled={busy} className="min-h-10 justify-self-start rounded bg-slate-900 px-4 text-lg font-medium text-white disabled:opacity-60">{busy ? text.busy : text.submit}</button>
    </form>
  </section>;
}
