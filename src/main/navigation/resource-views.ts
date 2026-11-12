import type { BlockedKind } from "@shared/contracts/resources";
import type { ResourcePolicy } from "./resource-policy";
import type { ViewHandle } from "./view-factory";

/** At most one approved resource view, openable only while the exam is Active and always closable. */
export function createResourceViews(ports: {
  canOpen(): boolean; policy(): ResourcePolicy; create(): ViewHandle; report(kind: BlockedKind, url: string): void;
}) {
  let current: ViewHandle | undefined;
  function close() {
    const view = current;
    current = undefined;
    try { view?.close(); } catch { /* Release must always complete. */ }
  }
  return {
    isOpen: () => current !== undefined,
    open(url: string): boolean {
      if (!ports.canOpen()) return false;
      if (!ports.policy().canOpenResource(url)) { ports.report("navigation", url); return false; }
      close();
      const view = ports.create();
      current = view;
      view.load(url).catch(() => { if (current === view) close(); });
      return true;
    },
    close,
  };
}
export type ResourceViews = ReturnType<typeof createResourceViews>;

/** Views never outlive the Active phase: suspension, release and emergency exit all close them. */
export function closeViewsWithRestriction(lockdown: { onState(listener: (state: { phase: string }) => void): () => void }, views: ResourceViews) {
  return lockdown.onState(state => { if (state.phase !== "Active") views.close(); });
}
