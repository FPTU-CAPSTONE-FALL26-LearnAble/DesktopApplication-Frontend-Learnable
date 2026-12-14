/**
 * Main keeps one camera on/off line in its private local audit (ADR 0011), but gestures and proctoring recording may
 * each hold the camera. This counts the holders, so the audit says on when the first one starts and off only when the
 * last one stops.
 */
let holders = 0;

/** Marks the camera in use; call the returned function once when this holder stops. */
export function holdCamera(): () => void {
  holders += 1;
  // Repeated ons are kept on purpose: after a renderer reload main may still think the camera is on.
  report("on");
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holders = Math.max(0, holders - 1);
    if (holders === 0) report("off");
  };
}

/** The audit is best effort: a missing or failing bridge never stops the camera's real work. */
function report(state: "on" | "off"): void {
  try { window.learnable?.reportCameraState?.(state); } catch { /* Not recorded. */ }
}

/** Tests only. */
export function resetCameraHolders(): void { holders = 0; }
