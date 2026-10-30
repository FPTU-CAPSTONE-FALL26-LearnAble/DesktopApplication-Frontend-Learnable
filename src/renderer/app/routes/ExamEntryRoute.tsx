import { useParams } from "react-router";
import { useExamHandoff } from "@/features/exam-day";
import { ExamRoute } from "@/features/exam-taking";
/** App composition owns the handoff between independent features. */
export function ExamEntryRoute() {
  const { sessionId } = useParams<"sessionId">();
  const { session, deviceResult } = useExamHandoff();
  const matches = session?.sessionId === sessionId;
  return <ExamRoute knownSession={matches ? session ?? undefined : undefined} deviceResult={matches ? deviceResult : null} />;
}
