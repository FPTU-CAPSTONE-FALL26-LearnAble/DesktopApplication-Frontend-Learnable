import { describeElement, enteredAreas } from "@/lib/accessibility/describeElement";
import { a11ySettingsStore } from "../store/a11ySettings";

/** Content hidden from assistive technology, which Read aloud keeps silent about too. */
const HIDDEN = '[aria-hidden="true"]';

/**
 * Explicit alternative for students without an external screen reader.
 * Speaks focused context and changed live messages only after opt-in.
 */
export function startReadAloud(): () => void {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth) return () => {};
  let lastFocus: { target: HTMLElement; text: string } | undefined;
  /** Where focus was before, so entering a named area (a form, a dialog) says its name once. */
  let previousTarget: Element | null = null;
  let stateTimer: ReturnType<typeof setTimeout> | undefined;
  const speakFocus = (event: { target: EventTarget | null }) => {
    if (!a11ySettingsStore.getState().readAloud || !(event.target instanceof HTMLElement)) return;
    const target = event.target;
    // Hidden from assistive technology (development controls, say): a screen reader says nothing here, so neither do we.
    if (target.closest(HIDDEN)) return;
    const own = describeElement(target);
    if (!own) return;
    if (lastFocus?.target === target && lastFocus.text === own) return;
    const entered = previousTarget === target ? [] : enteredAreas(previousTarget, target);
    previousTarget = target;
    const text = [...entered, own].join(". ");
    lastFocus = { target, text: own };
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
    attributes: true, attributeFilter: ["aria-checked", "aria-pressed"] });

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
