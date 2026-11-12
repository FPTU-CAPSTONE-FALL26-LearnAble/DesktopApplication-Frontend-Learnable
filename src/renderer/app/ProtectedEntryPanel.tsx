import { useAuthStore } from "@/features/auth";
import type { PreflightResult } from "@shared/contracts/preflight";
import { PreflightPanel } from "./PreflightPanel";

/** Composition supplies the enrollment selected by the existing exam-day flow. */
export function ProtectedEntryPanel({ examId, scheduleId, onEntry }: { examId: string; scheduleId?: string; onEntry: (result: PreflightResult) => Promise<void> }) {
  const user = useAuthStore(state => state.user);
  if (!user) return <p role="alert">Sign in before protected admission.</p>;
  return <PreflightPanel key={`${user.id}:${scheduleId ?? examId}`} scope={scheduleId ? { scheduleId, candidateId: user.id } : { examId, candidateId: user.id }} onEntry={async result => {
    await onEntry(result);
  }} />;
}
