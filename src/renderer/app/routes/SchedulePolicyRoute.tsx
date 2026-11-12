import { z } from "zod";
import { useParams } from "react-router";
import { useAuthStore } from "@/features/auth";
import type { PreflightApi } from "@shared/contracts/preflight";
import { PreflightPanel } from "../PreflightPanel";

/**
 * Restriction-free review of the signed policy for the schedule the student selected.
 * Only the schedule identity is named here; the backend resolves enrollment and institution from the sign-in.
 */
export function SchedulePolicyRoute({ api }: { api?: PreflightApi }) {
  const user = useAuthStore(state => state.user);
  const { scheduleId } = useParams<"scheduleId">();
  if (!user) return <main className="p-6"><h1 className="text-2xl font-medium">Sign in before policy review</h1><a href="#/">Return to sign in</a></main>;
  const id = z.string().uuid().safeParse(scheduleId);
  if (!id.success) return <main className="p-6"><p role="alert">This exam schedule link is not valid. Return to your exam list and select the schedule again.</p><a href="#/">Return to exam preparation</a></main>;
  return <main>
    <div className="p-6"><a href="#/">Return to exam preparation</a></div>
    <PreflightPanel key={`${user.id}:${id.data}`} scope={{ scheduleId: id.data, candidateId: user.id }} api={api} />
  </main>;
}
