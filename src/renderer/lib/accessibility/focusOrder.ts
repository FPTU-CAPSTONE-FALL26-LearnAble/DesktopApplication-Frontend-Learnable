const FOCUSABLE = [
  "a[href]", "button", "input:not([type=hidden])", "select", "textarea", "summary",
  "[tabindex]", "[contenteditable]:not([contenteditable=false])",
].join(",");

/** Whether Tab would stop on `element`: enabled, shown, outside anything hidden from assistive technology. */
function tabbable(element: HTMLElement): boolean {
  if (element.tabIndex < 0 || element.matches(":disabled") || element.closest("[inert], [aria-hidden=true], [hidden]")) return false;
  return element.getClientRects().length > 0;
}

/**
 * Moves focus to the next (1) or previous (-1) control in Tab order, wrapping at either end, and returns it. Controls
 * behind an open modal are hidden from assistive technology, so focus stays inside the modal. Positive tabindex is not
 * honoured: the app uses none.
 */
export function moveFocus(direction: 1 | -1, root: ParentNode = document): HTMLElement | null {
  const controls = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(tabbable);
  if (!controls.length) return null;
  const current = document.activeElement instanceof HTMLElement ? controls.indexOf(document.activeElement) : -1;
  const next = current < 0
    ? (direction === 1 ? controls[0] : controls[controls.length - 1])
    : controls[(current + direction + controls.length) % controls.length];
  next.focus();
  return next;
}
