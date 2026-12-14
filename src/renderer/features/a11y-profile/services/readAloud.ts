import { describeElement, enteredAreas } from "@/lib/accessibility/describeElement";
import { a11ySettingsStore } from "../store/a11ySettings";

const utterance = (text: string, langFrom: Element | null) => {
  const spoken = new SpeechSynthesisUtterance(text);
  spoken.rate = a11ySettingsStore.getState().speechRate;
  spoken.lang = langFrom?.closest("[lang]")?.getAttribute("lang") || document.documentElement.lang || "en";
  return spoken;
};

/** Starts fresh speech, clearing any paused state so Chromium does not leave the new utterance paused. */
function speakFresh(synth: SpeechSynthesis, utterances: SpeechSynthesisUtterance[]): void {
  synth.cancel();
  if (synth.paused) synth.resume();
  for (const item of utterances) synth.speak(item);
}

/**
 * Says `text` once with the computer voice, whether or not Read aloud is on: the confirmation that it went off, and
 * the start-up hint for a student who has no screen reader yet.
 */
export function speakNow(text: string): void {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth) return;
  speakFresh(synth, [utterance(text, null)]);
}

/** Speech that runs between recorded clips: `done` settles true when it was said through, false when cut off. */
export interface SpokenStep {
  done: Promise<boolean>;
  cancel(): void;
}

/**
 * Says `text` with the computer voice, whether or not Read aloud is on, and reports when it ends, so the next recorded
 * clip starts only after it. Chromium sometimes never fires `end`, so a generous limit settles it anyway. Without speech
 * synthesis (tests, a broken voice) it settles true at once and the clips still play.
 */
export function speakAndWait(text: string): SpokenStep {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth || typeof SpeechSynthesisUtterance === "undefined" || !text.trim()) {
    return { done: Promise.resolve(true), cancel: () => {} };
  }
  let settle: (finished: boolean) => void = () => {};
  const done = new Promise<boolean>((resolve) => {
    let settled = false;
    let limit: ReturnType<typeof setTimeout> | undefined;
    settle = (finished) => {
      if (settled) return;
      settled = true;
      clearTimeout(limit);
      resolve(finished);
    };
    const spoken = utterance(text, null);
    spoken.onend = () => settle(true);
    spoken.onerror = () => settle(false);
    const rate = spoken.rate > 0 ? spoken.rate : 1;
    limit = setTimeout(() => settle(true), 3000 + (text.length * 120) / rate);
    speakFresh(synth, [spoken]);
  });
  return {
    done,
    cancel: () => {
      settle(false);
      synth.cancel();
    },
  };
}

/**
 * Pauses or resumes the active computer voice speech without turning Read aloud off.
 * Returns true if speech was paused or resumed, false when nothing is speaking.
 */
export function toggleReadAloudPause(): boolean {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth) return false;
  if (synth.paused) {
    synth.resume();
    return true;
  }
  if (synth.speaking) {
    synth.pause();
    return true;
  }
  return false;
}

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
    const own = describeElement(target);
    if (!own) return;
    if (lastFocus?.target === target && lastFocus.text === own) return;
    const entered = previousTarget === target ? [] : enteredAreas(previousTarget, target);
    previousTarget = target;
    const text = [...entered, own].join(". ");
    lastFocus = { target, text: own };
    speakFresh(synth, [utterance(text, target)]);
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
    speakFresh(synth, messages.map((region) => utterance(region.textContent!.trim(), region)));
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
