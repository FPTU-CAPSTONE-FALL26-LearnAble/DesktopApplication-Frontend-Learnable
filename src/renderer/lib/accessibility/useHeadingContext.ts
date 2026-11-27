import { useEffect, useId, useRef } from "react";

/**
 * One part of what a screen's heading says after its title.
 *
 * Prefer `id`: the heading is then described by text the student can also see, so the spoken and the shown words
 * never drift apart. Use `text` only for words shown nowhere on the screen (a keyboard hint, a spoken summary).
 */
export type HeadingPart = { id: string } | { text: string };
/** In speaking order. Falsy entries are skipped, so a screen can write `shown && { id: "…" }`. */
export type HeadingParts = readonly (HeadingPart | null | undefined | false | "")[];

const references = (element: Element) => (element.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);

function setReferences(element: Element, ids: string[]) {
  const unique = [...new Set(ids)];
  if (unique.length) element.setAttribute("aria-describedby", unique.join(" "));
  else element.removeAttribute("aria-describedby");
}

/**
 * Give the screen's entry focus its context: focuses `main h1` once per screen and describes it by `parts`, while
 * keeping any description the heading already had. `null`: the screen leaves the heading undescribed.
 */
export function useHeadingContext(parts: HeadingParts | null, screenKey?: string) {
  const id = useId();
  const partsRef = useRef(parts);
  partsRef.current = parts;
  const updateRef = useRef<((parts: HeadingParts | null) => void) | undefined>(undefined);
  // Parts are rebuilt on every render; only a change in what they say updates the heading.
  const key = JSON.stringify(parts);

  useEffect(() => {
    const heading = document.querySelector<HTMLElement>("main h1");
    if (!heading) return;
    /** Ids this hook put on the heading, and the hidden spans it made for unseen words. */
    let owned: string[] = [];
    let spans: HTMLElement[] = [];
    const clear = () => {
      spans.forEach((span) => span.remove());
      spans = [];
      const others = references(heading).filter((reference) => !owned.includes(reference));
      owned = [];
      return others;
    };
    const update = (next: HeadingParts | null) => {
      const others = clear();
      owned = (next ?? []).filter((part): part is HeadingPart => Boolean(part)).map((part, index) => {
        if ("id" in part) return part.id;
        const span = document.createElement("span");
        span.id = `${id}-${index}`;
        span.hidden = true;
        span.textContent = part.text;
        // Before the heading, not after: aria-describedby finds it anywhere, and `h1 + section` layout rules still match.
        heading.before(span);
        spans.push(span);
        return span.id;
      });
      setReferences(heading, [...others, ...owned]);
    };
    update(partsRef.current);
    if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: false });
    updateRef.current = update;
    return () => {
      updateRef.current = undefined;
      setReferences(heading, clear());
    };
  }, [id, screenKey]);

  useEffect(() => { updateRef.current?.(partsRef.current); }, [key]);
}
