import { a11ySettingsStore } from "../store/a11ySettings";

/**
 * Explicit alternative for students without an external screen reader.
 * Speaks focused context and changed live messages only after opt-in.
 */
export function startReadAloud(): () => void {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth) return () => {};
  const referencedText = (element: Element, attribute: string) =>
    (element.getAttribute(attribute) ?? "").split(/\s+/).filter(Boolean)
      .map((id) => document.getElementById(id)?.textContent?.trim()).filter(Boolean).join(". ");
  const speakFocus = (event: { target: EventTarget | null }) => {
    if (!a11ySettingsStore.getState().readAloud || !(event.target instanceof HTMLElement)) return;
    const target = event.target;
    const name = referencedText(target, "aria-labelledby") || target.getAttribute("aria-label") ||
      (target instanceof HTMLInputElement ? [...(target.labels ?? [])].map((label) => label.textContent?.trim()).join(". ") : target.textContent?.trim());
    const description = referencedText(target, "aria-describedby");
    const role = target.getAttribute("role");
    const checked = target.getAttribute("aria-checked") ?? (target instanceof HTMLInputElement && target.type === "radio" ? String(target.checked) : null);
    const state = role === "radio" || checked !== null ? (checked === "true" ? "Selected" : "Not selected") : "";
    const text = [name, description, state].filter(Boolean).join(". ");
    if (!text) return;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = target.closest("[lang]")?.getAttribute("lang") || document.documentElement.lang || "en";
    synth.speak(utterance);
  };
  document.addEventListener("focusin", speakFocus);
  if (document.activeElement !== document.body && document.activeElement !== document.documentElement) {
    speakFocus({ target: document.activeElement });
  }
  const liveSelector = '[aria-live], [role="alert"], [role="status"]';

  const observer = new MutationObserver((records) => {
    if (!a11ySettingsStore.getState().readAloud) return;
    const regions = new Set<Element>();
    for (const record of records) {
      const region = (record.target instanceof Element
        ? record.target
        : record.target.parentElement
      )?.closest(liveSelector);
      if (region) regions.add(region);
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches(liveSelector)) regions.add(node);
        node.querySelectorAll(liveSelector).forEach((live) => regions.add(live));
      }
    }
    const messages = [...regions].filter((region) => region.isConnected && region.getAttribute("aria-live") !== "off" && region.textContent?.trim());
    if (!messages.length) return;
    // Discard stale queued context; each region contributes its final text once.
    synth.cancel();
    for (const region of messages) {
      const text = region.textContent!.trim();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = region.closest("[lang]")?.getAttribute("lang") || document.documentElement.lang || "en";
      synth.speak(utterance);
    }
  });

  observer.observe(document.body, { childList: true, characterData: true, subtree: true });

  const stopWhenOff = a11ySettingsStore.subscribe((s, prev) => {
    if (prev.readAloud && !s.readAloud) synth.cancel();
  });

  return () => {
    observer.disconnect();
    document.removeEventListener("focusin", speakFocus);
    stopWhenOff();
    synth.cancel();
  };
}
