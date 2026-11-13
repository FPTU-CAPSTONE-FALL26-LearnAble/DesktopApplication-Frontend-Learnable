import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/features/auth";
import { PreflightPanel } from "../PreflightPanel";
import { Navigate, useNavigate, useParams } from "react-router";
import { useLockdown } from "../useLockdown";
import { SuspensionPanel } from "../SuspensionPanel";
import { SignInAgainPanel } from "../SignInAgainPanel";
import { ServiceConnectivity } from "../ServiceConnectivity";
import { admitProtected, developmentIssuer, getDevelopmentAttemptScope, resetDevelopmentAttempt } from "@/api/admission";
import { ExamRoute } from "@/features/exam-taking";

export function PreflightRoute() {
  const user = useAuthStore(state => state.user);
  const { attemptId } = useParams<"attemptId">();
  const navigate = useNavigate();
  const restriction = useLockdown();
  const [examId, setExamId] = useState(developmentIssuer ? "demo-exam" : "");
  const fixture = Boolean(developmentIssuer);
  const discovery = useQuery({
    queryKey: ["protected-demo-scope", user?.id],
    queryFn: () => getDevelopmentAttemptScope(user!.id),
    enabled: Boolean(fixture && user && restriction?.phase === "Idle"),
    retry: false,
  });
  const rememberedExam = discovery.data?.examId;
  const selectedExam = rememberedExam ?? examId;
  if (!user) return <main className="p-6"><h1>Sign in before policy review</h1><a href="#/">Return to sign in</a></main>;
  const admission = restriction?.admission;
  if (fixture && restriction && admission?.candidateId === user.id) {
    if (admission.sessionId !== attemptId && restriction.phase !== "Released") {
      return <Navigate to={`/preflight/${encodeURIComponent(admission.sessionId)}`} replace />;
    }
    if (admission.sessionId === attemptId) return <><ServiceConnectivity state={restriction} /><SuspensionPanel state={restriction} /><SignInAgainPanel state={restriction} /><ExamRoute demoSession admission={admission} candidateId={user.id} candidateName={user.fullName}
      knownAttempt={{ attemptId, examName: "Protected development exam", endsAt: new Date(admission.deadline).toISOString(),
        durationMinutes: Math.max(0, Math.ceil((admission.deadline - admission.serverTime) / 60000)) }}
      authoritativeDeadline={admission.deadline} answeringAllowed={restriction.canAnswer} /></>;
  }
  const enter = fixture && restriction?.phase === "Idle" && discovery.isSuccess ? async (result: { preflightId: string }) => {
    const admitted = await admitProtected(result.preflightId, undefined, undefined, Boolean(rememberedExam));
    await navigate(`/preflight/${encodeURIComponent(admitted.sessionId)}`, { replace: true });
  } : undefined;
  return <main>
    <div className="p-6"><a href="#/">Return to exam preparation</a><label className="ml-4">Selected exam ID <input id="exam-policy-scope" className="min-h-10 rounded border px-2" value={selectedExam} readOnly={Boolean(rememberedExam)} maxLength={128} onChange={e => setExamId(e.target.value)} /></label></div>
    {fixture && <p className="max-w-prose px-6">Development issuer. Use synthetic answers only. {rememberedExam ? "Review fresh policy to recover your existing demo attempt." : "Select an exam ID to start a protected demo."}</p>}
    {fixture && rememberedExam && restriction?.phase === "Idle" && <p className="px-6"><button type="button" className="min-h-10 rounded border px-4" onClick={() => void resetDevelopmentAttempt(user.id).then(() => discovery.refetch())}>Reset demo attempt (development only)</button> Forgets the previous demo attempt, including a submitted one, so the demo can be repeated.</p>}
    {fixture && discovery.isError && <p role="alert">Unable to locate your demo attempt. <button onClick={() => void discovery.refetch()}>Retry recovery lookup</button></p>}
    {fixture && discovery.isFetching && <p role="status">Looking for an existing demo attempt…</p>}
    {selectedExam && (!fixture || discovery.isSuccess) && <PreflightPanel key={`${user.id}:${selectedExam}`} scope={{ examId: selectedExam, candidateId: user.id }} onEntry={enter} />}
  </main>;
}
