import type { PlayerAttempt } from "@shared/domain/exam";
import type { Admission, LockdownState } from "@shared/contracts/lockdown";
import type { DeviceResult } from "@shared/domain/devices";
import type { ExamInfoProps } from "@/shared/ui/patterns/exam/ExamInfo";
import { BackendAttemptRoute } from "./BackendAttemptRoute";

interface Props {
  admission?: Admission;
  answeringAllowed?: boolean;
  authoritativeDeadline?: number;
  knownAttempt?: PlayerAttempt;
  deviceResult?: DeviceResult | null;
  candidateId?: string;
  candidateName?: string;
  /** The lockdown's view of the exam service; see BackendAttemptRoute. */
  connectivity?: LockdownState["connectivity"];
  /** Exam identity for the player header (name, code, server verification image). */
  exam?: ExamInfoProps;
}

/** Guarded live player for a backend attempt. App composition supplies identity and the exam-day handoff. */
export function ExamRoute(props: Props = {}) {
  return <BackendAttemptRoute admission={props.admission} knownAttempt={props.knownAttempt} candidateId={props.candidateId} candidateName={props.candidateName} authoritativeDeadline={props.authoritativeDeadline} answeringAllowed={props.answeringAllowed} deviceResult={props.deviceResult ?? null} connectivity={props.connectivity} exam={props.exam} />;
}
