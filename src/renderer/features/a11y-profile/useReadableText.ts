import { useEffect, type RefObject } from "react";
import { accessibleText } from "@/lib/accessibility/describeElement";
import { useA11ySettings } from "./store/a11ySettings";

/**
 * Text blocks found by tag. A `div` or `span` counts when it holds text of its own. A group that should be read as
 * one phrase (a status banner, a label/value tile) opts in with `data-readable`.
 */
const TEXT_BLOCKS = "p, li, h1, h2, h3, h4, h5, h6, dt, dd, td, th, caption, figcaption, blockquote, legend, [data-readable], div, span";
const BY_OWN_TEXT = new Set(["DIV", "SPAN"]);
/** Controls already reachable by Tab; a block that contains one is left alone so the control keeps its own stop. */
const CONTROLS = "a[href], button, input, select, textarea, summary, [contenteditable], [tabindex]:not([tabindex='-1']):not([data-read-aloud-stop])";
const INSIDE_CONTROL = "a[href], button, label, summary, [role='button'], [role='radio'], [role='checkbox'], [role='tab'], [role='link'], [role='option']";
/** Not shown on screen, so a Tab stop there would show no focus. */
const UNSEEN = "[aria-hidden='true'], [hidden], .sr-only";

export const READ_ALOUD_STOP = "data-read-aloud-stop";

/**
 * While Read aloud is on, makes every visible piece of text inside `root` a Tab stop and clickable, so the student can
 * reach it and Read aloud (which speaks whatever has focus) reads it. A block that holds a control keeps out of the
 * way; nested blocks are read once, by the outermost. Off again, every element gets its own tabindex back.
 * Screen reader users are unaffected unless they turn Read aloud on: their reader already reads text in browse mode.
 */
export function useReadableText(root: RefObject<HTMLElement | null> | HTMLElement, enabled = true): void {
  const readAloud = useA11ySettings((s) => s.readAloud);
  const active = enabled && readAloud;
  useEffect(() => {
    const container = root instanceof HTMLElement ? root : root.current;
    if (!active || !container) return;
    const marked = new Map<HTMLElement, string | null>();
    const mark = () => {
      for (const block of container.querySelectorAll<HTMLElement>(TEXT_BLOCKS)) {
        if (marked.has(block) || !eligible(block, container, marked)) continue;
        marked.set(block, block.getAttribute("tabindex"));
        block.setAttribute("tabindex", "0");
        block.setAttribute(READ_ALOUD_STOP, "");
      }
    };
    mark();
    let queued = false;
    const observer = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      queueMicrotask(() => { queued = false; mark(); });
    });
    observer.observe(container, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      for (const [block, tabindex] of marked) {
        block.removeAttribute(READ_ALOUD_STOP);
        if (tabindex === null) block.removeAttribute("tabindex");
        else block.setAttribute("tabindex", tabindex);
      }
    };
  }, [root, active]);
}

function eligible(block: HTMLElement, container: HTMLElement, marked: Map<HTMLElement, string | null>): boolean {
  if (BY_OWN_TEXT.has(block.tagName) && !block.hasAttribute("data-readable") && !hasOwnText(block)) return false;
  if (block.closest(UNSEEN) || block.closest(INSIDE_CONTROL)) return false;
  if (block.tabIndex >= 0 && block.hasAttribute("tabindex")) return false;
  if (block.querySelector(CONTROLS)) return false;
  for (let parent = block.parentElement; parent && parent !== container; parent = parent.parentElement) {
    if (marked.has(parent)) return false;
  }
  return accessibleText(block) !== "";
}

const hasOwnText = (element: Element) =>
  [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
