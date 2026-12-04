import type { Page } from "@playwright/test";

export interface Announcement {
  text: string;
  politeness: string;
  /** True when the live region was already in the DOM before its text changed (required for screen readers to speak it). */
  regionExistedBefore: boolean;
  at: number;
}

const SELECTOR = "[aria-live], [role=status], [role=alert], [role=log], [role=timer], [role=marquee]";

/**
 * Starts recording changes to live regions. Call before the action that should announce something,
 * then read with `announcements()`.
 */
export async function watchLiveRegions(page: Page): Promise<void> {
  await page.evaluate((selector) => {
    const w = window as unknown as { __live?: { log: unknown[]; observer: MutationObserver; seen: WeakSet<Element> } };
    w.__live?.observer.disconnect();
    const seen = new WeakSet<Element>(document.querySelectorAll(selector));
    const log: unknown[] = [];
    const politeness = (el: Element) => el.getAttribute("aria-live") ?? ({ alert: "assertive", status: "polite", log: "polite", timer: "off", marquee: "off" } as Record<string, string>)[el.getAttribute("role") ?? ""] ?? "polite";
    const last = new WeakMap<Element, string>();
    const observer = new MutationObserver(records => {
      for (const r of records) {
        const target = r.target.nodeType === 1 ? (r.target as Element) : r.target.parentElement;
        const region = target?.closest(selector);
        if (!region) {
          // A region inserted together with its text: the screen reader never saw it empty.
          for (const added of Array.from(r.addedNodes)) {
            if (added.nodeType !== 1) continue;
            const el = added as Element;
            const regions = [el.matches(selector) ? el : null, ...Array.from(el.querySelectorAll(selector))].filter(Boolean) as Element[];
            for (const reg of regions) {
              const text = reg.textContent?.trim();
              if (text) log.push({ text, politeness: politeness(reg), regionExistedBefore: false, at: performance.now() });
              seen.add(reg);
            }
          }
          continue;
        }
        const text = region.textContent?.trim() ?? "";
        if (!text || last.get(region) === text) continue;
        last.set(region, text);
        log.push({ text, politeness: politeness(region), regionExistedBefore: seen.has(region), at: performance.now() });
        seen.add(region);
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    w.__live = { log, observer, seen };
  }, SELECTOR);
}

export async function announcements(page: Page): Promise<Announcement[]> {
  return page.evaluate(() => ((window as unknown as { __live?: { log: Announcement[] } }).__live?.log ?? []) as never);
}
