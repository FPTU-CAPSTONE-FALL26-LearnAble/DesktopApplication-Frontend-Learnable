/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { CONTRAST_THEMES, type ContrastTheme } from "./contrastTheme";

/**
 * Which reading voices, speeds and colour themes students may choose (UC-62,
 * UC-73), and the defaults a student is moved to when their own choice is no
 * longer offered. Web and desktop share these rules (BR-17).
 *
 * Students read with the voices installed on their own device (Web Speech),
 * so a voice option names words to find in a device voice's name, for example
 * "HoaiMy" matches "Microsoft HoaiMy Online (Natural) - Vietnamese (Vietnam)".
 * The option whose `match` is `ANY_VOICE` stands for every other installed
 * voice of its language.
 *
 * The themes themselves are built in (`contrastTheme.ts`, each with text at
 * 7:1 or more); the configuration only shows or hides them.
 *
 * Until the server stores this configuration, every app uses
 * `BUILT_IN_VOICES_AND_THEMES`.
 */

export const voiceGenders = ["Female", "Male", "Neutral"] as const;
export const voiceLanguages = ["vi-VN", "en-US"] as const;
export type VoiceGender = (typeof voiceGenders)[number];

/** Matches every installed voice of the option's language not matched by another option. */
export const ANY_VOICE = "*";

export type VoiceOption = {
  voiceKey: string;
  displayName: string;
  languageCode: string;
  gender: VoiceGender;
  /** Words found in the device voice's name, or `ANY_VOICE`. */
  match: string;
  isActive: boolean;
};

export type SpeedRange = { min: number; max: number; default: number };

export type ThemeOption = { theme: ContrastTheme; isAvailable: boolean };

export type VoicesAndThemesConfig = {
  voices: VoiceOption[];
  defaultVoiceKey: string | null;
  speed: SpeedRange;
  themes: ThemeOption[];
  defaultTheme: ContrastTheme;
};

/** The speeds any configuration may allow, in steps a student can pick. */
export const SPEED_LIMITS = { min: 0.5, max: 2, step: 0.25 } as const;

export const BUILT_IN_VOICES_AND_THEMES: VoicesAndThemesConfig = {
  voices: [
    { voiceKey: "vi-hoaimy", displayName: "Hoài My", languageCode: "vi-VN", gender: "Female", match: "HoaiMy", isActive: true },
    { voiceKey: "vi-namminh", displayName: "Nam Minh", languageCode: "vi-VN", gender: "Male", match: "NamMinh", isActive: true },
    { voiceKey: "vi-linh", displayName: "Linh", languageCode: "vi-VN", gender: "Female", match: "Linh", isActive: true },
    { voiceKey: "vi-google", displayName: "Google Tiếng Việt", languageCode: "vi-VN", gender: "Female", match: "Google Tiếng Việt", isActive: true },
    { voiceKey: "vi-device", displayName: "Other Vietnamese voices on the device", languageCode: "vi-VN", gender: "Neutral", match: ANY_VOICE, isActive: true },
    { voiceKey: "en-jenny", displayName: "Jenny", languageCode: "en-US", gender: "Female", match: "Jenny", isActive: true },
    { voiceKey: "en-samantha", displayName: "Samantha", languageCode: "en-US", gender: "Female", match: "Samantha", isActive: true },
    { voiceKey: "en-google", displayName: "Google US English", languageCode: "en-US", gender: "Female", match: "Google US English", isActive: true },
    { voiceKey: "en-device", displayName: "Other English voices on the device", languageCode: "en-US", gender: "Neutral", match: ANY_VOICE, isActive: true },
  ],
  defaultVoiceKey: "en-device",
  speed: { min: 0.5, max: 2, default: 1 },
  themes: CONTRAST_THEMES.map((theme) => ({ theme, isAvailable: true })),
  defaultTheme: "default",
};

/* ------------------------------------------------------------- validation */

export type ConfigProblem =
  | { code: "noVoice" }
  | { code: "defaultVoiceHidden" }
  | { code: "languageWithoutVoice"; languageCode: string }
  | { code: "speedOutOfLimits" }
  | { code: "speedOrder" }
  | { code: "noTheme" }
  | { code: "defaultThemeHidden" };

/** Everything that stops a configuration from being saved, in the order it is shown. */
export function validateVoicesAndThemes(config: VoicesAndThemesConfig): ConfigProblem[] {
  const problems: ConfigProblem[] = [];
  const active = config.voices.filter((voice) => voice.isActive);
  if (!active.length) problems.push({ code: "noVoice" });
  if (!config.defaultVoiceKey || !active.some((voice) => voice.voiceKey === config.defaultVoiceKey)) {
    problems.push({ code: "defaultVoiceHidden" });
  }
  for (const languageCode of voiceLanguages) {
    if (config.voices.some((v) => v.languageCode === languageCode) && !active.some((v) => v.languageCode === languageCode)) {
      problems.push({ code: "languageWithoutVoice", languageCode });
    }
  }
  const { min, max, default: normal } = config.speed;
  if ([min, max, normal].some((value) => !Number.isFinite(value) || value < SPEED_LIMITS.min || value > SPEED_LIMITS.max)) {
    problems.push({ code: "speedOutOfLimits" });
  } else if (!(min <= normal && normal <= max)) {
    problems.push({ code: "speedOrder" });
  }
  const shown = config.themes.filter((option) => option.isAvailable);
  if (!shown.length) problems.push({ code: "noTheme" });
  if (!shown.some((option) => option.theme === config.defaultTheme)) problems.push({ code: "defaultThemeHidden" });
  return problems;
}

/* ----------------------------------------------------------------- themes */

export const availableThemes = (config: VoicesAndThemesConfig): ContrastTheme[] =>
  CONTRAST_THEMES.filter((theme) => config.themes.some((option) => option.theme === theme && option.isAvailable));

/** The theme a student reads in: their own while it is offered, otherwise the default. */
export function resolveTheme(config: VoicesAndThemesConfig, theme: ContrastTheme): { theme: ContrastTheme; moved: boolean } {
  const offered = availableThemes(config);
  if (offered.includes(theme)) return { theme, moved: false };
  const fallback = offered.includes(config.defaultTheme) ? config.defaultTheme : (offered[0] ?? "default");
  return { theme: fallback, moved: true };
}

/* ----------------------------------------------------------------- speeds */

/** Every speed a student can pick, from the slowest allowed to the fastest. */
export function speedSteps(config: VoicesAndThemesConfig): number[] {
  const steps: number[] = [];
  for (let value = config.speed.min; value <= config.speed.max + 1e-9; value += SPEED_LIMITS.step) {
    steps.push(Math.round(value * 100) / 100);
  }
  if (!steps.includes(config.speed.default)) steps.push(config.speed.default);
  return steps.sort((a, b) => a - b);
}

/** A saved speed inside the allowed range: the nearest end when it falls outside. */
export const clampSpeed = (config: VoicesAndThemesConfig, rate: number) =>
  Number.isFinite(rate) ? Math.min(config.speed.max, Math.max(config.speed.min, rate)) : config.speed.default;

/* ----------------------------------------------------------------- voices */

/** What a device voice offers; `SpeechSynthesisVoice` fits. */
export type DeviceVoice = { voiceURI: string; name: string; lang: string; default?: boolean };

const fold = (text: string | undefined) =>
  (text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();

const sameLanguage = (voice: DeviceVoice, languageCode: string) =>
  (voice.lang ?? "").toLowerCase().replace("_", "-").startsWith(languageCode.slice(0, 2).toLowerCase());

/** The option a device voice belongs to: a named one first, else the language's `ANY_VOICE` option. */
export function voiceOptionFor(config: VoicesAndThemesConfig, voice: DeviceVoice): VoiceOption | null {
  const options = config.voices.filter((option) => sameLanguage(voice, option.languageCode));
  const name = fold(voice.name);
  return (
    options.find((option) => option.match !== ANY_VOICE && fold(option.match) && name.includes(fold(option.match))) ??
    options.find((option) => option.match === ANY_VOICE) ??
    null
  );
}

/** Installed voices of a language that students may use, in the order the device lists them. */
export function allowedDeviceVoices<V extends DeviceVoice>(config: VoicesAndThemesConfig, voices: readonly V[], languageCode: string): V[] {
  return voices.filter(
    (voice) => sameLanguage(voice, languageCode) && !isNoveltyVoice(voice) && voiceOptionFor(config, voice)?.isActive === true,
  );
}

/** The device voice's name without a trailing "(English (United States))", folded for comparing. */
const plainName = (voice: DeviceVoice) => fold((voice.name ?? "").replace(/\s*\(.*$/, ""));

/**
 * macOS lists joke and singing voices as ordinary English voices ("Albert",
 * "Bad News", "Cellos", "Zarvox"...). They croak, whisper or sing the words,
 * so they are never a reading voice, whatever the configuration allows.
 */
const NOVELTY_VOICES = new Set(
  [
    "Albert", "Bad News", "Bahh", "Bells", "Boing", "Bubbles", "Cellos", "Deranged", "Good News", "Hysterical",
    "Jester", "Organ", "Pipe Organ", "Superstar", "Trinoids", "Whisper", "Wobble", "Zarvox",
  ].map(fold),
);

/** Whether a device voice is one of the joke or singing voices, which nobody can read with. */
export const isNoveltyVoice = (voice: DeviceVoice) => NOVELTY_VOICES.has(plainName(voice));

/** Old synthesiser voices: usable, and some students choose them, but never the voice to start with. */
const ROBOTIC_VOICES = new Set(
  ["Fred", "Junior", "Kathy", "Ralph", "Eddy", "Flo", "Grandma", "Grandpa", "Reed", "Rocko", "Sandy", "Shelley"].map(fold),
);

/**
 * How well a voice suits a student who has not chosen one: lower is better.
 * The device's own default voice first, then the voices LearnAble names (in
 * the order it lists them), then the language's region, and old synthesiser
 * voices last. Ties keep the order the device lists them in.
 */
function startingRank(config: VoicesAndThemesConfig, voice: DeviceVoice, languageCode: string): number {
  const option = voiceOptionFor(config, voice);
  const named = option && option.match !== ANY_VOICE ? config.voices.indexOf(option) : config.voices.length;
  const region = (voice.lang ?? "").toLowerCase().replace("_", "-") === languageCode.toLowerCase() ? 0 : 1;
  const robotic = ROBOTIC_VOICES.has(plainName(voice)) ? 1 : 0;
  return robotic * 1e6 + (voice.default ? 0 : 1e5) + named * 10 + region;
}

/**
 * The voice a student hears in a language: their own while it is allowed and
 * installed, otherwise the best installed voice of the default option, otherwise
 * the best allowed one (`startingRank`). A default option that stands for "any
 * voice on the device" names no voice, so every allowed voice is considered:
 * its first voice on a Mac is a joke voice, not the system's reading voice.
 * `moved` is true when a saved choice was replaced because it is no longer
 * allowed (not when it is merely missing on this device).
 */
export function resolveVoice<V extends DeviceVoice>(
  config: VoicesAndThemesConfig,
  voices: readonly V[],
  languageCode: string,
  savedUri: string | null,
): { voice: V | null; moved: boolean } {
  const allowed = allowedDeviceVoices(config, voices, languageCode);
  const saved = savedUri ? voices.find((voice) => voice.voiceURI === savedUri) : undefined;
  if (saved && allowed.includes(saved)) return { voice: saved, moved: false };
  const ofDefault = allowed.filter((voice) => {
    const option = voiceOptionFor(config, voice);
    return option?.voiceKey === config.defaultVoiceKey && option.match !== ANY_VOICE;
  });
  const best = (candidates: V[]) =>
    candidates.reduce<V | null>(
      (chosen, voice) =>
        chosen && startingRank(config, chosen, languageCode) <= startingRank(config, voice, languageCode) ? chosen : voice,
      null,
    );
  const preferred = best(ofDefault) ?? best(allowed);
  const moved = Boolean(saved && sameLanguage(saved, languageCode) && !allowed.includes(saved));
  return { voice: preferred, moved };
}
