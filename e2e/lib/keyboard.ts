import type { Page } from "@playwright/test";

export interface FocusStop {
  /** tag[role] "name" — enough to recognise the element in a log. */
  label: string;
  /** Stable key for cycle detection. */
  key: string;
  onBody: boolean;
  visible: boolean;
  ring: boolean;
}

/** Describes document.activeElement, including whether a focus indicator is drawn. */
export async function focused(page: Page): Promise<FocusStop> {
  return page.evaluate(() => {
    const e = document.activeElement as HTMLElement | null;
    if (!e || e === document.body || e === document.documentElement) return { label: "<body>", key: "body", onBody: true, visible: false, ring: false };
    const tag = e.tagName.toLowerCase();
    const r = e.getAttribute("role");
    const name = (e.getAttribute("aria-label") || (e as HTMLInputElement).labels?.[0]?.textContent || e.textContent || "").replace(/\s+/g, " ").trim().slice(0, 50);
    const box = e.getBoundingClientRect();
    const visible = box.width > 0 && box.height > 0 && box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth;
    // The indicator may be drawn by a close wrapper (CodeMirror outlines .cm-editor.cm-focused, not .cm-content).
    let ring = false;
    for (let n: Element | null = e, i = 0; n && i < 3 && !ring; n = n.parentElement, i++) {
      const s = getComputedStyle(n);
      ring = (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || (s.boxShadow !== "none" && s.boxShadow !== "");
    }
    // Path of indexes from <body> identifies the node even when names repeat.
    const path: number[] = [];
    for (let n: Element | null = e; n && n !== document.body; n = n.parentElement) path.unshift(Array.prototype.indexOf.call(n.parentElement?.children ?? [], n));
    return { label: `${tag}${r ? `[${r}]` : ""} "${name}"`, key: path.join("."), onBody: false, visible, ring };
  });
}

export interface TabWalk { stops: FocusStop[]; completedCycle: boolean; problems: string[] }

/**
 * Presses Tab until focus comes back to the first stop (a full cycle) or `max` presses.
 * Chromium wraps focus inside the page view, so returning to the first stop is the normal end.
 */
export async function tabWalk(page: Page, max = 150, key = "Tab"): Promise<TabWalk> {
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.getSelection()?.removeAllRanges(); });
  const stops: FocusStop[] = [];
  const problems: string[] = [];
  let completedCycle = false;
  for (let i = 0; i < max; i++) {
    // Tab indents inside CodeMirror; Escape then Tab is its documented way out (checked separately in F7).
    if (await page.evaluate(() => !!document.activeElement?.closest(".cm-content"))) await page.keyboard.press("Escape");
    await page.keyboard.press(key);
    // Focus styles use `transition-all`: measure once the outline has grown in.
    await page.waitForTimeout(160);
    const stop = await focused(page);
    if (stops.length && stop.key === stops[0].key) { completedCycle = true; break; }
    stops.push(stop);
    if (stop.onBody) problems.push(`Tab ${i + 1}: focus on <body>`);
    else {
      if (!stop.visible) problems.push(`Tab ${i + 1}: ${stop.label} is focused but not on screen`);
      if (!stop.ring) problems.push(`Tab ${i + 1}: ${stop.label} has no visible focus indicator`);
    }
    // The same element twice in a row means Tab is stuck.
    if (stops.length > 1 && stops[stops.length - 2].key === stop.key && !stop.onBody) { problems.push(`Tab ${i + 1}: focus stuck on ${stop.label}`); break; }
  }
  if (!completedCycle) problems.push(`no full Tab cycle within ${max} presses (possible trap; last: ${stops.at(-1)?.label})`);
  return { stops, completedCycle, problems };
}

export const formatWalk = (w: TabWalk) => w.stops.map((s, i) => `${String(i + 1).padStart(3)}. ${s.label}${s.ring ? "" : "  (no ring)"}${s.visible ? "" : "  (off screen)"}`).join("\n");
