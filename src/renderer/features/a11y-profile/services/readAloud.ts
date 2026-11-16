import { a11ySettingsStore } from "../store/a11ySettings";

/**
 * Explicit alternative for students without an external screen reader.
 * Speaks focused context and changed live messages only after opt-in.
 */
export function startReadAloud(): () => void {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth) return () => {};
  const accessibleText = (root: Element): string => {
    const parts: string[] = [];
    const walk = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.textContent) parts.push(node.textContent);
        return;
      }
      if (node instanceof Element) {
        if (node.getAttribute("aria-hidden") === "true") return;
        node.childNodes.forEach(walk);
      }
    };
    walk(root);
    return parts.join("").trim();
  };
  const referencedText = (element: Element, attribute: string) =>
    (element.getAttribute(attribute) ?? "").split(/\s+/).filter(Boolean)
      .map((id) => {
        const ref = document.getElementById(id);
        return ref ? accessibleText(ref) : "";
      }).filter(Boolean).join(". ");
  let lastFocus: { target: HTMLElement; text: string } | undefined;
  let stateTimer: ReturnType<typeof setTimeout> | undefined;
  const speakFocus = (event: { target: EventTarget | null }) => {
    if (!a11ySettingsStore.getState().readAloud || !(event.target instanceof HTMLElement)) return;
    const target = event.target;
    const labelText = [...document.querySelectorAll("label")]
      .filter((label) => label.control === target)
      .map((label) => accessibleText(label)).filter(Boolean).join(". ");
    const name = referencedText(target, "aria-labelledby") || target.getAttribute("aria-label") ||
      labelText || target.textContent?.trim();
    const description = referencedText(target, "aria-describedby");
    const role = target.getAttribute("role");
    const checked = target.getAttribute("aria-checked") ?? (target instanceof HTMLInputElement && target.type === "radio" ? String(target.checked) : null);
    const state = role === "radio" || checked !== null ? (checked === "true" ? "Selected" : "Not selected") : "";
    const text = [name, description, state].filter(Boolean).join(". ");
    if (!text) return;
    if (lastFocus?.target === target && lastFocus.text === text) return;
    lastFocus = { target, text };
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = a11ySettingsStore.getState().speechRate;
    utterance.lang = target.closest("[lang]")?.getAttribute("lang") || document.documentElement.lang || "en";
    synth.speak(utterance);
  };
  const onFocus = (event: FocusEvent) => {
    lastFocus = undefined;
    speakFocus(event);
  };
  // Allow roving radio focus to settle before speaking selection mutations.
  // The newly focused option already speaks its final state through onFocus.
  const onControlChange = () => {
    const target = document.activeElement;
    clearTimeout(stateTimer);
    stateTimer = setTimeout(() => {
      if (target === document.activeElement) speakFocus({ target });
    }, 0);
  };
  document.addEventListener("focusin", onFocus);
  document.addEventListener("change", onControlChange);
  if (document.activeElement !== document.body && document.activeElement !== document.documentElement) {
    speakFocus({ target: document.activeElement });
  }
  const liveSelector = '[aria-live], [role="alert"], [role="status"]';

  const observer = new MutationObserver((records) => {
    if (!a11ySettingsStore.getState().readAloud) return;
    const regions = new Set<Element>();
    for (const record of records) {
      if (record.type === "attributes") {
        if (record.target === document.activeElement) onControlChange();
        continue;
      }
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
      utterance.rate = a11ySettingsStore.getState().speechRate;
      utterance.lang = region.closest("[lang]")?.getAttribute("lang") || document.documentElement.lang || "en";
      synth.speak(utterance);
    }
  });

  observer.observe(document.body, { childList: true, characterData: true, subtree: true,
    attributes: true, attributeFilter: ["aria-checked"] });

  const stopWhenOff = a11ySettingsStore.subscribe((s, prev) => {
    if (prev.readAloud && !s.readAloud) {
      clearTimeout(stateTimer);
      lastFocus = undefined;
      synth.cancel();
    }
  });

  return () => {
    observer.disconnect();
    clearTimeout(stateTimer);
    document.removeEventListener("focusin", onFocus);
    document.removeEventListener("change", onControlChange);
    stopWhenOff();
    synth.cancel();
  };
}
