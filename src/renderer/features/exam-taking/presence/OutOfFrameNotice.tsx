import { TriangleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/primitives/alert";
import { examPlayer } from "@/strings";

/**
 * The on-screen MSG16 while the camera cannot see the student. It never takes focus or blocks answering.
 * Not a live region: usePresenceMonitor already speaks the message, so a screen reader would otherwise say it twice.
 */
export function OutOfFrameNotice({ away }: { away: boolean }) {
  if (!away) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center px-4">
      <Alert role="note" data-testid="out-of-frame-notice"
        className="pointer-events-auto max-w-xl border-2 border-warning-foreground text-base shadow-lg">
        <TriangleAlert aria-hidden className="text-warning-foreground" />
        <AlertTitle className="text-lg font-semibold">{examPlayer.outOfFrame}</AlertTitle>
        <AlertDescription className="text-base text-foreground">{examPlayer.outOfFrameDetail}</AlertDescription>
      </Alert>
    </div>
  );
}
