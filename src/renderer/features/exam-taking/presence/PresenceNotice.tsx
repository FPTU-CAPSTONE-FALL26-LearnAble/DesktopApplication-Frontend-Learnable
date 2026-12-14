import { TriangleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/primitives/alert";
import { examPlayer } from "@/strings";
import type { PresenceState } from "./usePresenceMonitor";

/**
 * The on-screen presence warning: MSG16 while the camera cannot see the student, or the one-person rule while it sees
 * someone else too. It never takes focus or blocks answering. Not a live region: usePresenceMonitor already speaks the
 * message, so a screen reader would otherwise say it twice.
 */
export function PresenceNotice({ state }: { state: PresenceState }) {
  const message = state.away
    ? { title: examPlayer.outOfFrame, detail: examPlayer.outOfFrameDetail }
    : state.crowded ? { title: examPlayer.anotherPerson, detail: examPlayer.anotherPersonDetail } : null;
  if (!message) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center px-4">
      <Alert role="note" data-testid="presence-notice"
        className="pointer-events-auto max-w-xl border-2 border-warning-foreground text-base shadow-lg">
        <TriangleAlert aria-hidden className="text-warning-foreground" />
        <AlertTitle className="text-lg font-semibold">{message.title}</AlertTitle>
        <AlertDescription className="text-base text-foreground">{message.detail}</AlertDescription>
      </Alert>
    </div>
  );
}
