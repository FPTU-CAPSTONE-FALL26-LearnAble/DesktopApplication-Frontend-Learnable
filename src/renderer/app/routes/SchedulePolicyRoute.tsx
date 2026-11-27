import { z } from "zod";
import { useParams } from "react-router";
import { useAuthStore } from "@/features/auth";
import type { PreflightApi } from "@shared/contracts/preflight";
import { PreflightPanel } from "../PreflightPanel";
import { preflight as t } from "@/strings";

/**
 * Restriction-free review of the exam rules and device readiness for the schedule the student selected.
 * Only the schedule identity is named here; main confirms eligibility and resolves the enrollment itself.
 */
export function SchedulePolicyRoute({ api }: { api?: PreflightApi }) {
  const user = useAuthStore(state => state.user);
  const { scheduleId } = useParams<"scheduleId">();
  if (!user) return <main className="p-6"><h1 className="text-2xl font-medium">{t.policySignIn}</h1><a href="#/">{t.returnToSignIn}</a></main>;
  const id = z.string().uuid().safeParse(scheduleId);
  if (!id.success) return <main className="p-6"><p role="alert">{t.invalidLink}</p><a href="#/">{t.returnToPreparation}</a></main>;
  return <main>
    <div className="p-6"><a href="#/">{t.returnToPreparation}</a></div>
    <PreflightPanel key={`${user.id}:${id.data}`} scope={{ scheduleId: id.data }} api={api} />
  </main>;
}
