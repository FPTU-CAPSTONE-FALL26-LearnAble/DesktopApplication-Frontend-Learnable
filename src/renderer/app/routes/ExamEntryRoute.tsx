import { useParams } from "react-router";
import { useExamHandoff, signOutAll } from "@/features/exam-day";
import { ExamRoute } from "@/features/exam-taking";
import { useAuthStore } from "@/features/auth";
import { useLockdown } from "../useLockdown";
import { ProtectedEntryPanel } from "../ProtectedEntryPanel";
import { admitProtected, admitScheduleProtected } from "@/api/admission";
import { SuspensionPanel } from "../SuspensionPanel";
import { ServiceConnectivity } from "../ServiceConnectivity";
/** App composition owns the handoff between independent features. */
export function ExamEntryRoute() {
  const { sessionId } = useParams<"sessionId">();
  const { session, deviceResult, enrollment } = useExamHandoff();
  const user = useAuthStore((state) => state.user);
  const restriction = useLockdown();
  const backendAttempt = Boolean(enrollment?.scheduleId);
  const admittedId = backendAttempt ? restriction?.admission?.attemptId : restriction?.admission?.sessionId;
  if (!restriction?.admission || admittedId !== sessionId || restriction.candidateId !== user?.id
    || (backendAttempt && restriction.admission.examId !== enrollment?.scheduleId)) {
    return <main className="p-6"><p role="status">Answering is blocked until protected admission is verified. Existing attempt recovery keeps the original deadline.</p>
      {(enrollment?.scheduleId || enrollment?.enrollmentId) && user && restriction?.phase === "Idle" ? <ProtectedEntryPanel examId={enrollment.enrollmentId ?? enrollment.scheduleId!} scheduleId={enrollment.scheduleId ?? undefined} onEntry={async result => { if (enrollment.scheduleId) await admitScheduleProtected(result.preflightId, enrollment.scheduleId); else await admitProtected(result.preflightId); }} /> : <p>Use emergency recovery if needed. A released demo requires an app restart and service reconciliation.</p>}
    </main>;
  }
  const matches = session?.sessionId === sessionId;
  return <><ServiceConnectivity state={restriction} /><SuspensionPanel state={restriction} /><ExamRoute admission={restriction.admission} backendAttempt={backendAttempt} candidateId={user?.id} candidateName={user?.fullName} onExit={restriction.phase === "Released" ? signOutAll : undefined} knownSession={matches ? session ?? undefined : undefined} deviceResult={matches ? deviceResult : null} answeringAllowed={restriction.canAnswer} authoritativeDeadline={restriction.admission.deadline} /></>;
}
