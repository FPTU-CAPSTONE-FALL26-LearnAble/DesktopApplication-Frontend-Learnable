import { useParams } from "react-router";
import { CheckOutStatus, useExamHandoff, useUserShortcuts } from "@/features/exam-day";
import { ExamRoute } from "@/features/exam-taking";
import { useAuthStore } from "@/features/auth";
import { useLockdown } from "../useLockdown";
import { useShiftImage } from "../useShiftImage";
import { ProtectedEntryPanel } from "../ProtectedEntryPanel";
import { admitSchedule } from "@/api/admission";
import { SuspensionPanel } from "../SuspensionPanel";
import { SignInAgainPanel } from "../SignInAgainPanel";
import { ServiceConnectivity } from "../ServiceConnectivity";
import { examEntry } from "@/strings";
/** App composition owns the handoff between independent features. */
export function ExamEntryRoute() {
  const { attemptId } = useParams<"attemptId">();
  const { attempt, deviceResult, enrollment } = useExamHandoff();
  const user = useAuthStore((state) => state.user);
  const shortcuts = useUserShortcuts(user?.id);
  const restriction = useLockdown();
  const shiftImage = useShiftImage(enrollment ? restriction?.admission?.scheduleId : undefined);
  if (!restriction?.admission || restriction.admission.attemptId !== attemptId || restriction.candidateId !== user?.id
    || (enrollment && restriction.admission.examId !== enrollment.scheduleId)) {
    return <main className="p-6"><p role="status">{examEntry.blocked}</p>
      {enrollment && user && restriction?.phase === "Idle" ? <ProtectedEntryPanel scheduleId={enrollment.scheduleId} onEntry={async result => { await admitSchedule(result.preflightId, enrollment.scheduleId); }} /> : <p>{examEntry.recoveryHint}</p>}
    </main>;
  }
  const matches = attempt?.attemptId === attemptId;
  return <><ServiceConnectivity state={restriction} /><SuspensionPanel state={restriction} /><SignInAgainPanel state={restriction} /><ExamRoute admission={restriction.admission} candidateId={user?.id} candidateCode={user?.userCode} candidateName={user?.fullName} knownAttempt={matches ? attempt ?? undefined : undefined} deviceResult={matches ? deviceResult : null} shortcuts={shortcuts} answeringAllowed={restriction.canAnswer} authoritativeDeadline={restriction.admission.deadline} connectivity={restriction.connectivity}
    exam={enrollment ? { name: enrollment.examName, id: enrollment.subjectCode, ...(shiftImage ? { image: { src: shiftImage } } : {}) } : undefined}
    room={enrollment?.room} seat={enrollment?.seat}
    afterSubmission={enrollment ? <CheckOutStatus /> : undefined} /></>;
}
