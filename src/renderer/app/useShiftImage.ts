import { useEffect, useState } from "react";
import { loadShiftImage } from "@/api/shiftImage";

/**
 * An object URL of the admitted schedule's shift image for the player header, or `undefined` until it arrives or when
 * there is none (the header then keeps its placeholder). Loaded once per schedule and freed when it changes.
 */
export function useShiftImage(scheduleId: string | undefined, load: typeof loadShiftImage = loadShiftImage): string | undefined {
  const [image, setImage] = useState<{ scheduleId: string; url: string }>();
  useEffect(() => {
    if (!scheduleId) return;
    let url: string | undefined;
    let cancelled = false;
    void load().then(blob => {
      if (!blob || cancelled) return;
      url = URL.createObjectURL(blob);
      setImage({ scheduleId, url });
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
      setImage(undefined);
    };
  }, [scheduleId, load]);
  return image && image.scheduleId === scheduleId ? image.url : undefined;
}
