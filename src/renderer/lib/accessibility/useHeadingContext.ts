import { useEffect, useId, useRef } from "react";

/** Give screen entry focus its context while retaining other descriptions. */
export function useHeadingContext(entry: string | null, screenKey?: string) {
  const id = useId();
  const entryRef = useRef(entry);
  entryRef.current = entry;
  const updateRef = useRef<((entry: string | null) => void) | undefined>(undefined);

  useEffect(() => {
    const heading = document.querySelector<HTMLElement>("main h1");
    if (!heading) return;
    const description = document.createElement("span");
    description.id = id;
    description.hidden = true;
    const update = (entry: string | null) => {
      const title = heading.textContent?.trim() ?? "";
      description.textContent = entry?.startsWith(title)
        ? entry.slice(title.length).replace(/^[.\s]+/, "") : entry ?? "";
    };
    update(entryRef.current);
    // Before the heading, not after: aria-describedby finds it anywhere, and `h1 + section` layout rules still match.
    heading.before(description);
    const references = (heading.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
    heading.setAttribute("aria-describedby", [...references, id].join(" "));
    if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: false });
    updateRef.current = update;
    return () => {
      updateRef.current = undefined;
      description.remove();
      const remaining = (heading.getAttribute("aria-describedby") ?? "")
        .split(/\s+/).filter(reference => reference && reference !== id);
      if (remaining.length) heading.setAttribute("aria-describedby", remaining.join(" "));
      else heading.removeAttribute("aria-describedby");
    };
  }, [id, screenKey]);

  useEffect(() => { updateRef.current?.(entry); }, [entry]);
}
