import { useState } from "react";
import { useAuthStore } from "@/features/auth";
import { PreflightPanel } from "../PreflightPanel";

export function PreflightRoute() {
  const user = useAuthStore(state => state.user);
  const [examId, setExamId] = useState("");
  if (!user) return <main className="p-6"><h1>Sign in before policy review</h1><a href="#/">Return to sign in</a></main>;
  return <main>
    <div className="p-6"><a href="#/">Return to exam preparation</a><label className="ml-4">Selected exam ID <input className="min-h-10 rounded border px-2" value={examId} maxLength={128} onChange={e => setExamId(e.target.value)} /></label></div>
    {examId && <PreflightPanel key={`${user.id}:${examId}`} scope={{ examId, candidateId: user.id }} />}
  </main>;
}
