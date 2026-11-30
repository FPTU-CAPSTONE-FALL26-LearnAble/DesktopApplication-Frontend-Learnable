import { useEffect, useState } from "react";
import { createDebugLogger } from "@/lib/debug";
import type { Ports } from "../machine/types";

const log = createDebugLogger("device-check");

/**
 * The live picture of the camera that passed. Changing camera, failing again or leaving stops every track, so the
 * camera is never held into the next screen; a stream that arrives too late is stopped at once.
 */
export function useCameraPreview(ports: Ports, deviceId: string | undefined): MediaStream | null {
  const [stream, setStream] = useState<MediaStream | null>(null);
  useEffect(() => {
    const open = ports.camera.openPreview;
    if (!deviceId || !open) return;
    let cancelled = false;
    let opened: MediaStream | null = null;
    open(deviceId)
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((track) => track.stop());
          return;
        }
        opened = s;
        setStream(s);
      })
      .catch((error) => log("preview: could not open →", error));
    return () => {
      cancelled = true;
      opened?.getTracks().forEach((track) => track.stop());
      setStream(null);
    };
  }, [ports, deviceId]);
  return stream;
}
