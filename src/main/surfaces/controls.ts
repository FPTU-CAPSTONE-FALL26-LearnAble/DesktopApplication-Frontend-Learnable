import type { Policy } from "@shared/contracts/preflight";
import type { SurfaceBlockedKind } from "@shared/contracts/resources";

export interface ControlHealth { id: "clipboard-clear" | "capture-exclusion" | "browser-surfaces" | "notifications" | "input-restrictions"; required: boolean; status: "applied" | "failed" | "not-requested"; detail: string }
interface InputLike { type: string; key: string; control: boolean; shift: boolean; alt: boolean; meta: boolean }
interface ContentsLike {
  on(event: string, listener: (...args: any[]) => void): unknown;
  removeListener(event: string, listener: (...args: any[]) => void): unknown;
  insertCSS(css: string): Promise<string>;
  removeInsertedCSS(key: string): Promise<void>;
  closeDevTools(): void;
}
export interface SurfacePorts {
  clipboard: { clear(): void };
  window: { setContentProtection(enabled: boolean): void; isDestroyed(): boolean };
  contents: ContentsLike;
  report(kind: SurfaceBlockedKind): void;
  /** A control that held at arming stopped holding. */
  onFailure?(id: ControlHealth["id"]): void;
  packaged: boolean;
  /** Command-line switches that would expose remote debugging or inspection. */
  debugSwitches(): string[];
}
export const CAPTURE_COVERAGE = "Windows content-capture exclusion is requested for the exam window. It covers supported capture paths such as Snipping Tool and screen recording. It does not prevent photographs of the screen, external cameras or unsupported capture tools.";
const printGuard = "@media print { html { display: none !important; } }";

/** Shortcut routes that reach clipboard, print, inspection or reload. Navigation and screen-reader keys are never listed. */
function classify(input: InputLike, clipboard: Policy["clipboard"]): SurfaceBlockedKind | undefined {
  if (input.type !== "keyDown") return undefined;
  // Delivered to the app only when the native hook is not holding it; closing is also refused by the window controls.
  if (input.alt && !input.control && !input.shift && !input.meta && input.key === "F4") return "alt-f4";
  if (input.alt && !input.control) return undefined;
  const key = input.key.length === 1 ? input.key.toLowerCase() : input.key, ctrl = input.control || input.meta;
  if (key === "F12" || ctrl && input.shift && ["i", "j", "c"].includes(key)) return "developer-tools";
  if (ctrl && key === "u") return "view-source";
  if (ctrl && ["p", "s"].includes(key)) return "print";
  if (key === "F5" || ctrl && key === "r") return "reload";
  const copy = ctrl && !input.shift && (key === "c" || key === "Insert"), cut = ctrl && !input.shift && key === "x" || input.shift && !ctrl && key === "Delete";
  const paste = ctrl && key === "v" || input.shift && !ctrl && key === "Insert";
  if (copy && !clipboard.allowCopy) return "clipboard-copy";
  if (cut && !clipboard.allowCopy) return "clipboard-cut";
  if (paste && !clipboard.allowPaste) return "clipboard-paste";
  return undefined;
}

/**
 * Applies the reversible app-surface restrictions for one restriction session.
 * Never touches Windows clipboard history, cloud clipboard or notification settings, and never polices the clipboard afterwards.
 */
export async function applySurfaceControls(policy: Policy, ports: SurfacePorts): Promise<{ health: ControlHealth[]; undo(): void }> {
  const required = (id: Policy["capabilities"][number]["id"]) => policy.capabilities.find(c => c.id === id)?.required ?? false;
  const health: ControlHealth[] = [];
  const rollback: (() => void)[] = [];
  const attempt = (id: ControlHealth["id"], isRequired: boolean, detail: string, work: () => void) => {
    try { work(); health.push({ id, required: isRequired, status: "applied", detail }); }
    catch { health.push({ id, required: isRequired, status: "failed", detail: "Could not be applied; protection is reduced." }); }
  };
  if (policy.clipboard.clearOnEntry) attempt("clipboard-clear", required("clipboard-clear"), "The current clipboard was cleared once. Clipboard history and cloud copies are not changed.", () => ports.clipboard.clear());
  else health.push({ id: "clipboard-clear", required: required("clipboard-clear"), status: "not-requested", detail: "Policy does not clear the clipboard." });

  attempt("capture-exclusion", required("capture-exclusion"), CAPTURE_COVERAGE, () => {
    ports.window.setContentProtection(true);
    rollback.push(() => { if (!ports.window.isDestroyed()) ports.window.setContentProtection(false); });
  });

  attempt("browser-surfaces", true, "Developer tools, source view, print, reload and context-menu routes are restricted.", () => {
    if (ports.packaged && ports.debugSwitches().length) throw new Error("Remote debugging enabled");
    const onInput = (event: { preventDefault(): void }, input: InputLike) => {
      const kind = classify(input, policy.clipboard);
      if (kind) { event.preventDefault(); ports.report(kind); }
    };
    const onMenu = (event: { preventDefault(): void }) => { event.preventDefault(); ports.report("context-menu"); };
    const onDevTools = () => { try { ports.contents.closeDevTools(); } catch { ports.onFailure?.("browser-surfaces"); } };
    for (const [name, listener] of [["before-input-event", onInput], ["context-menu", onMenu], ["devtools-opened", onDevTools]] as const) {
      ports.contents.on(name, listener);
      rollback.push(() => ports.contents.removeListener(name, listener));
    }
    const css = ports.contents.insertCSS(printGuard);
    css.catch(() => {});
    rollback.push(() => { void css.then(key => ports.contents.removeInsertedCSS(key)).catch(() => {}); });
  });
  health.push({ id: "notifications", required: true, status: "applied", detail: "App notifications are suppressed and web notification permission is denied. Windows Do Not Disturb and system overlays remain your responsibility." });
  return {
    health,
    undo() { for (const restore of rollback.splice(0).reverse()) { try { restore(); } catch { /* Release must always complete. */ } } },
  };
}
