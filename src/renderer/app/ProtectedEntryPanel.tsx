import { useAuthStore } from "@/features/auth";
import type { PreflightResult } from "@shared/contracts/preflight";
import { PreflightPanel, type PreflightEntry } from "./PreflightPanel";

/** Composition supplies the schedule selected by the existing exam-day flow. */
export function ProtectedEntryPanel({ scheduleId, onEntry, embedded, entry }: { scheduleId: string; onEntry: (result: PreflightResult) => Promise<void>; embedded?: boolean; entry?: PreflightEntry }) {
  const user = useAuthStore(state => state.user);
  if (!user) return <p role="alert">Sign in before protected admission.</p>;
  return <PreflightPanel key={`${user.id}:${scheduleId}`} scope={{ scheduleId }} embedded={embedded} entry={entry} onEntry={async result => {
    await onEntry(result);
  }} />;
}
