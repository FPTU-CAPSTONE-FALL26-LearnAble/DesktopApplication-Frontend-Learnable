import { Camera, CameraOff } from "lucide-react";
import { examPlayer, testDay } from "@/strings";

export type CameraBannerNotice = "unavailable" | "denied" | "resumed";

/**
 * Visible proctoring-camera banner shown at the top of the live exam player whenever the recording camera fails
 * (`unavailable` / `denied`) and briefly when it recovers (`resumed`).
 *
 * Visual layer only: `useProctoringRecording` already speaks each change through the shared announcer, so this banner
 * deliberately has no `role="alert"` or `aria-live` to prevent screen readers from speaking it twice.
 */
export function CameraRecordingBanner({ notice }: { notice: CameraBannerNotice | null }) {
  if (!notice) return null;
  const recovered = notice === "resumed";
  const tone = recovered ? "success" : "warning";
  return (
    <div
      role="group"
      aria-label={testDay.common.bannerLabel[tone]}
      className={
        recovered
          ? "flex w-full items-center gap-3 border-b border-border bg-success px-4 py-2.5 text-base font-semibold text-success-foreground"
          : "flex w-full items-center gap-3 border-b border-border bg-warning px-4 py-2.5 text-base font-semibold text-warning-foreground"
      }
    >
      {recovered ? (
        <Camera aria-hidden className="size-5 shrink-0" />
      ) : (
        <CameraOff aria-hidden className="size-5 shrink-0" />
      )}
      <span data-readable>{examPlayer.recording[notice]}</span>
    </div>
  );
}
