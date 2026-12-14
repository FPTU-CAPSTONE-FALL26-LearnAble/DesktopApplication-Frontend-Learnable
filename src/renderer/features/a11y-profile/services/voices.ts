import { useSyncExternalStore } from "react";

/**
 * Which installed computer voice reads a language. Windows reads with its default voice unless told otherwise, so
 * Vietnamese copy would be read by an English voice (or English by "Microsoft An" on a Vietnamese Windows). Read
 * aloud therefore picks the voice itself.
 */

const synthesis = (): SpeechSynthesis | undefined =>
  typeof window !== "undefined" ? window.speechSynthesis : undefined;

const normalise = (lang: string) => lang.trim().toLowerCase().replace(/_/g, "-");
const primary = (lang: string) => normalise(lang).split("-")[0];

/**
 * The voice for `lang`: the same language and region first, then the same language, the computer's default and local
 * voices before others. `undefined` while the voice list has not loaded yet (Chromium fills it in a moment after
 * start-up), so callers keep the old behaviour then; `null` once it has loaded and no voice speaks the language.
 */
export function voiceFor(
  lang: string,
  voices: readonly SpeechSynthesisVoice[] = synthesis()?.getVoices?.() ?? [],
): SpeechSynthesisVoice | null | undefined {
  if (!voices.length) return undefined;
  const wanted = normalise(lang);
  const same = voices.filter((voice) => primary(voice.lang) === primary(wanted));
  if (!same.length) return null;
  const score = (voice: SpeechSynthesisVoice) =>
    (normalise(voice.lang) === wanted ? 4 : 0) + (voice.default ? 2 : 0) + (voice.localService ? 1 : 0);
  return [...same].sort((a, b) => score(b) - score(a))[0];
}

/**
 * True once the voice list has loaded and has no Vietnamese voice. Read aloud then stays silent on Vietnamese text
 * rather than have an English voice read it, as the web app does.
 */
export function vietnameseVoiceMissing(voices?: readonly SpeechSynthesisVoice[]): boolean {
  return voiceFor("vi", voices) === null;
}

function subscribe(onChange: () => void): () => void {
  const synth = synthesis();
  if (!synth?.addEventListener) return () => {};
  synth.addEventListener("voiceschanged", onChange);
  return () => synth.removeEventListener("voiceschanged", onChange);
}

/** {@link vietnameseVoiceMissing}, kept current as voices load or are installed. */
export function useVietnameseVoiceMissing(): boolean {
  return useSyncExternalStore(subscribe, () => vietnameseVoiceMissing(), () => false);
}
