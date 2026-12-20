import { describeElement, enteredAreas, joinSpoken, readOn, valueText } from "@/lib/accessibility/describeElement";
import { readAloud as words } from "@/strings";
import { a11ySettingsStore } from "../store/a11ySettings";
import type { Locale } from "@/shared/strings/catalog";
import { en } from "@/shared/strings/en";
import { vietnameseVoiceMissing, voiceFor } from "./voices";

/**
 * `text` as speech in the language of where it sits (its nearest `lang`, else the page's), read by a voice of that
 * language. Null when it is Vietnamese and no Vietnamese voice is installed: an English voice reading Vietnamese is
 * noise, so it is not said at all (the accessibility panel says why).
 */
const utterance = (text: string, langFrom: Element | null, lang?: string): SpeechSynthesisUtterance | null => {
  const spoken = new SpeechSynthesisUtterance(text);
  spoken.rate = a11ySettingsStore.getState().speechRate;
  spoken.lang = lang || langFrom?.closest("[lang]")?.getAttribute("lang") || document.documentElement.lang || "en";
  const voice = voiceFor(spoken.lang);
  if (voice) spoken.voice = voice;
  else if (voice === null && spoken.lang.toLowerCase().startsWith("vi")) return null;
  return spoken;
};

/**
 * Starts fresh speech, clearing any paused state so Chromium does not leave the new utterance paused. When nothing
 * can be said (Vietnamese with no Vietnamese voice), what is already speaking carries on rather than going quiet.
 */
function speakFresh(synth: SpeechSynthesis, utterances: (SpeechSynthesisUtterance | null)[]): void {
  const said = utterances.filter((item): item is SpeechSynthesisUtterance => item !== null);
  if (!said.length) return;
  synth.cancel();
  if (synth.paused) synth.resume();
  for (const item of said) synth.speak(item);
}

/**
 * When the language turns to Vietnamese while Read aloud is on and no Vietnamese voice is installed, says why Read
 * aloud has gone quiet. In English with an English voice, the only voice there is.
 */
export function explainMissingVietnameseVoice(locale: Locale): void {
  if (locale !== "vi" || !a11ySettingsStore.getState().readAloud || !vietnameseVoiceMissing()) return;
  speakNow(en.a11ySettings.noViVoice, "en");
}

/**
 * Says `text` once with the computer voice, whether or not Read aloud is on: the confirmation that it went off, and
 * the start-up hint for a student who has no screen reader yet. `lang` names its language when it is not the page's.
 */
export function speakNow(text: string, lang?: string): void {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth) return;
  speakFresh(synth, [utterance(text, null, lang)]);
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
  const spoken = synth && typeof SpeechSynthesisUtterance !== "undefined" && text.trim() ? utterance(text, null) : null;
  if (!synth || !spoken) {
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

/** Attributes that hold a slider's value. */
const VALUE_ATTRIBUTES = new Set(["aria-valuenow", "aria-valuetext"]);

/** A screen's main heading with no description of its own: Read aloud reads on into the text that introduces it. */
const isScreenHeading = (target: HTMLElement) =>
  target.tagName === "H1" && !target.hasAttribute("aria-describedby") && target.closest("main") !== null;

const ONE_LINE = new Set(["text", "email", "search", "tel", "url", "number"]);

/**
 * What typing says, as a screen reader echoes it: each character in a one-line field ("Space" for a space), each word
 * in a text box once it is ended by a space or punctuation. Nothing for a password, a deletion or pasted text, or
 * in other editors (the code editor has its own Ctrl+Shift+L).
 */
export function typedEcho(event: InputEvent): string {
  const field = event.target;
  if (event.inputType !== "insertText" || !event.data) return "";
  if (field instanceof HTMLInputElement && ONE_LINE.has(field.type)) {
    return event.data === " " ? words.space : event.data;
  }
  if (field instanceof HTMLTextAreaElement && /[\s.,;:!?]$/.test(event.data)) {
    const before = field.value.slice(0, field.selectionStart ?? field.value.length).replace(/[\s.,;:!?]+$/, "");
    return /(\S+)$/.exec(before)?.[1] ?? "";
  }
  return "";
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
    if (target === document.body || target === document.documentElement) return;
    const own = describeElement(target);
    if (!own) return;
    if (lastFocus?.target === target && lastFocus.text === own) return;
    // An area named like the element itself (a panel inside a section of the same name) is said once.
    const entered = (previousTarget === target ? [] : enteredAreas(previousTarget, target))
      .filter((area) => !own.startsWith(area));
    previousTarget = target;
    const intro = isScreenHeading(target) ? readOn(target) : "";
    const text = joinSpoken([...entered, own, intro]);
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
    let valueChanged: HTMLElement | undefined;
    for (const record of records) {
      if (record.type === "attributes") {
        if (record.target !== document.activeElement) continue;
        // A slider being moved says only its new value, not its whole description again.
        if (VALUE_ATTRIBUTES.has(record.attributeName ?? "")) valueChanged = record.target as HTMLElement;
        else onControlChange();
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
    if (valueChanged) {
      const value = valueText(valueChanged);
      if (value) {
        lastFocus = { target: valueChanged, text: describeElement(valueChanged) };
        speakFresh(synth, [utterance(value, valueChanged)]);
      }
    }
    const messages = [...regions].filter((region) =>
      region.isConnected &&
      region.getAttribute("aria-live") !== "off" &&
      !region.hasAttribute("data-no-read-aloud") &&
      region.textContent?.trim(),
    );
    if (!messages.length) return;
    // Discard stale queued context; each region contributes its final text once.
    speakFresh(synth, messages.map((region) => utterance(region.textContent!.trim(), region)));
  });

  observer.observe(document.body, { childList: true, characterData: true, subtree: true,
    attributes: true, attributeFilter: ["aria-checked", "aria-pressed", "aria-selected", "aria-expanded", ...VALUE_ATTRIBUTES] });

  const onTyped = (event: Event) => {
    if (!a11ySettingsStore.getState().readAloud || !(event instanceof InputEvent)) return;
    const echo = typedEcho(event);
    if (echo) speakFresh(synth, [utterance(echo, event.target as Element)]);
  };
  document.addEventListener("input", onTyped);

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
    document.removeEventListener("input", onTyped);
    stopWhenOff();
    synth.cancel();
  };
}
