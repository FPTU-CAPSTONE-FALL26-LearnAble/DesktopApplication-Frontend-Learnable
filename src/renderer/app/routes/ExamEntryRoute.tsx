import { useParams } from "react-router";
import { useExamHandoff, signOutAll } from "@/features/exam-day";
import { ExamRoute } from "@/features/exam-taking";
import { useAuthStore } from "@/features/auth";
import { useLockdown } from "../useLockdown";
import { ProtectedEntryPanel } from "../ProtectedEntryPanel";
import { admitSchedule } from "@/api/admission";
import { SuspensionPanel } from "../SuspensionPanel";
import { SignInAgainPanel } from "../SignInAgainPanel";
import { ServiceConnectivity } from "../ServiceConnectivity";
/** App composition owns the handoff between independent features. */
export function ExamEntryRoute() {
  const { attemptId } = useParams<"attemptId">();
  const { attempt, deviceResult, enrollment } = useExamHandoff();
  const user = useAuthStore((state) => state.user);
  const restriction = useLockdown();
  const backendAttempt = Boolean(enrollment?.scheduleId);
  const admittedId = backendAttempt ? restriction?.admission?.attemptId : restriction?.admission?.sessionId;
  if (!restriction?.admission || admittedId !== attemptId || restriction.candidateId !== user?.id
    || (backendAttempt && restriction.admission.examId !== enrollment?.scheduleId)) {
    return <main className="p-6"><p role="status">Answering is blocked until protected admission is verified. Existing attempt recovery keeps the original deadline.</p>
      {enrollment && user && restriction?.phase === "Idle" ? <ProtectedEntryPanel examId={enrollment.scheduleId} scheduleId={enrollment.scheduleId} onEntry={async result => { await admitSchedule(result.preflightId, enrollment.scheduleId); }} /> : <p>Use emergency recovery if needed. A released demo requires an app restart and service reconciliation.</p>}
    </main>;
  }
  const matches = attempt?.attemptId === attemptId;
  return <><ServiceConnectivity state={restriction} /><SuspensionPanel state={restriction} /><SignInAgainPanel state={restriction} /><ExamRoute admission={restriction.admission} backendAttempt={backendAttempt} candidateId={user?.id} candidateName={user?.fullName} onExit={restriction.phase === "Released" ? signOutAll : undefined} knownAttempt={matches ? attempt ?? undefined : undefined} deviceResult={matches ? deviceResult : null} answeringAllowed={restriction.canAnswer} authoritativeDeadline={restriction.admission.deadline} connectivity={restriction.connectivity}
    exam={enrollment ? { name: enrollment.examName, id: enrollment.subjectCode } : undefined} /></>;
}
