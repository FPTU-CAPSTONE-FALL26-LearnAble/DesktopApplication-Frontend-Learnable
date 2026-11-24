import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { getAttempt } from "@/api/attempt";
import type { PlayerAttempt } from "@shared/domain/exam";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { attemptSnapshotSchema } from "@shared/contracts/attempt";

export type AttemptSnapshotResult =
  | { status: "error"; retry: () => void }
  | { status: "loading" }
  | { status: "ready"; snapshot: AttemptSnapshot; candidateId: string };

/**
 * The attempt to show. The one the app already holds is used when it is this attempt and its deadline is not older
 * than the lockdown's; otherwise it is read from the exam service. The snapshot must be valid, be this attempt, and
 * not end before the lockdown's deadline. Once accepted, a later lockdown deadline does not reject it.
 */
export function useAttemptSnapshot({ attemptId, candidateId, knownAttempt, authoritativeDeadline }: {
  attemptId?: string;
  candidateId?: string;
  knownAttempt?: PlayerAttempt;
  authoritativeDeadline?: number;
}): AttemptSnapshotResult {
  const knownSnapshot = knownAttempt?.attemptId === attemptId ? knownAttempt?.attempt : undefined;
  const known = knownSnapshot && endsBefore(knownSnapshot.deadlineAt, authoritativeDeadline) ? undefined : knownSnapshot;

  const query = useQuery({
    queryKey: ["backend-attempt", candidateId, attemptId],
    queryFn: () => getAttempt(attemptId!),
    enabled: Boolean(candidateId && attemptId && !known),
    retry: false,
  });
  const source = known ?? query.data;
  const parsed = useMemo(() => attemptSnapshotSchema.safeParse(source), [source]);

  const [acceptedAttemptId, setAcceptedAttemptId] = useState<string | null>(null);
  const deadlineValid = acceptedAttemptId === attemptId
    || (parsed.success && !endsBefore(parsed.data.deadlineAt, authoritativeDeadline));
  const isThisAttempt = parsed.success && parsed.data.attemptId === attemptId;
  useEffect(() => {
    if (isThisAttempt && deadlineValid) setAcceptedAttemptId(attemptId!);
  }, [isThisAttempt, deadlineValid, attemptId]);

  const invalid = !candidateId || !attemptId || query.isError || (known && !parsed.success)
    || (parsed.success && (!isThisAttempt || !deadlineValid));
  if (invalid) return { status: "error", retry: () => void query.refetch() };
  if (!parsed.success) return { status: "loading" };
  return { status: "ready", snapshot: parsed.data, candidateId };
}

function endsBefore(deadlineAt: string, authoritativeDeadline?: number) {
  return authoritativeDeadline !== undefined && Date.parse(deadlineAt) < authoritativeDeadline;
}
