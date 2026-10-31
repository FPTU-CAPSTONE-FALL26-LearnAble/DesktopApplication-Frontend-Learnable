import { useParams } from "react-router";
import { useExamHandoff, signOutAll } from "@/features/exam-day";
import { ExamRoute } from "@/features/exam-taking";
import { useAuthStore } from "@/features/auth";
/** App composition owns the handoff between independent features. */
export function ExamEntryRoute() {
  const { sessionId } = useParams<"sessionId">();
  const { session, deviceResult } = useExamHandoff();
  const user = useAuthStore((state) => state.user);
  const matches = session?.sessionId === sessionId;
  return <ExamRoute candidateId={user?.id} candidateName={user?.fullName} onExit={signOutAll} knownSession={matches ? session ?? undefined : undefined} deviceResult={matches ? deviceResult : null} />;
}
