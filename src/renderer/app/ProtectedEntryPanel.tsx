import { useAuthStore } from "@/features/auth";
import type { PreflightResult } from "@shared/contracts/preflight";
import { PreflightPanel, type PreflightEntry } from "./PreflightPanel";

/** Composition supplies the enrollment selected by the existing exam-day flow. */
export function ProtectedEntryPanel({ examId, scheduleId, onEntry, embedded, entry }: { examId: string; scheduleId?: string; onEntry: (result: PreflightResult) => Promise<void>; embedded?: boolean; entry?: PreflightEntry }) {
  const user = useAuthStore(state => state.user);
  if (!user) return <p role="alert">Sign in before protected admission.</p>;
  return <PreflightPanel key={`${user.id}:${scheduleId ?? examId}`} scope={scheduleId ? { scheduleId } : { examId, candidateId: user.id }} embedded={embedded} entry={entry} onEntry={async result => {
    await onEntry(result);
  }} />;
}
