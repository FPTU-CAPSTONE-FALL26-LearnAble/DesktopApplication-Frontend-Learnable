import type { UserShortcut } from "@shared/contracts/userShortcuts";

/**
 * What a student's own shortcut does in the exam player (FR-52), by the exam service's keyboard action catalog:
 * - `nextQuestion` / `prevQuestion`: move through Contents, the questions and Review, like the gesture.
 * - `optionA`–`optionD`: select (single choice) or toggle (multiple response) the n-th displayed option.
 * - `read`: say what has focus without activating it.
 * - `toggleAudio`: pause or resume the open question's recorded audio.
 * - `nextItem` / `prevItem`: move focus to the next or previous control, like Tab; the screen reader says it.
 * - `activate`: activate the focused control, like Enter. Submitting still goes through its confirmation.
 */
export type ShortcutAction =
  | "nextQuestion" | "prevQuestion"
  | "optionA" | "optionB" | "optionC" | "optionD"
  | "read" | "toggleAudio"
  | "nextItem" | "prevItem" | "activate";

const ACTIONS: Readonly<Record<string, ShortcutAction>> = {
  NEXT_QUESTION: "nextQuestion",
  PREVIOUS_QUESTION: "prevQuestion",
  TOGGLE_OPTION_A: "optionA",
  TOGGLE_OPTION_B: "optionB",
  TOGGLE_OPTION_C: "optionC",
  TOGGLE_OPTION_D: "optionD",
  READ_FOCUSED_CONTENT: "read",
  TOGGLE_AUDIO_PLAYBACK: "toggleAudio",
  NEXT_ITEM: "nextItem",
  PREVIOUS_ITEM: "prevItem",
  ACTIVATE_FOCUSED_ITEM: "activate",
};

/** One key with its modifiers, as KeyboardEvent.code: the physical key, whatever the keyboard layout. */
export interface KeyChord {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  code: string;
}

export interface ShortcutBinding {
  chord: KeyChord;
  action: ShortcutAction;
}

/** The keys the exam service lets a student bind (UserShortcutRules.KeyCodes). */
const KEY_CODE = /^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown|Space|Enter|Escape)$/;
const MODIFIERS = ["Ctrl", "Alt", "Shift", "Meta"] as const;

/**
 * "Ctrl+Shift+KeyN" → its chord. Null for anything the exam service would not have saved: no key, two keys, an unknown
 * key, a repeated modifier, or no Ctrl, Alt or Meta.
 */
export function parseKeyCombination(text: string): KeyChord | null {
  const chord: KeyChord = { ctrl: false, alt: false, shift: false, meta: false, code: "" };
  for (const part of text.split("+").map((value) => value.trim())) {
    const modifier = MODIFIERS.find((name) => name.toLowerCase() === part.toLowerCase());
    if (modifier) {
      const flag = modifier.toLowerCase() as "ctrl" | "alt" | "shift" | "meta";
      if (chord[flag]) return null;
      chord[flag] = true;
    } else if (!chord.code && KEY_CODE.test(part)) {
      chord.code = part;
    } else {
      return null;
    }
  }
  return chord.code && (chord.ctrl || chord.alt || chord.meta) ? chord : null;
}

/**
 * The shortcuts the desktop honours: enabled, for an action the player offers, with a combination it can read. The
 * exam service keeps combinations unique; should two still match, the first listed wins.
 */
export function userShortcutBindings(shortcuts: readonly UserShortcut[]): ShortcutBinding[] {
  const bindings: ShortcutBinding[] = [];
  for (const { actionCode, keyCombination, isEnabled } of shortcuts) {
    const action = ACTIONS[actionCode.trim().toUpperCase()];
    const chord = isEnabled && action ? parseKeyCombination(keyCombination) : null;
    if (chord && action && !bindings.some((binding) => sameChord(binding.chord, chord))) bindings.push({ chord, action });
  }
  return bindings;
}

const sameChord = (a: KeyChord, b: KeyChord) =>
  a.code === b.code && a.ctrl === b.ctrl && a.alt === b.alt && a.shift === b.shift && a.meta === b.meta;

/** The part of a KeyboardEvent the matcher reads (testable without a DOM event). */
export interface ShortcutKeyEvent {
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  target: EventTarget | null;
  /** AltGr, which Windows reports as Ctrl+Alt, types a character rather than giving a command. */
  altGraph?: boolean;
}

/** Ctrl with these keys edits text: in a text field they keep that meaning, whatever the student bound to them. */
const EDITING_KEYS = new Set(["KeyA", "KeyC", "KeyV", "KeyX", "KeyY", "KeyZ"]);

/** A field the student types in, where Ctrl with arrows or editing keys keeps its text meaning. */
export const isTextEntry = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || target.matches("textarea, input:not([type=radio], [type=checkbox], [type=button], [type=submit])"));

/** The student's shortcut this key press makes, or null. */
export function matchShortcut(bindings: readonly ShortcutBinding[], event: ShortcutKeyEvent): ShortcutBinding | null {
  if (isTextEntry(event.target)) {
    if (event.altGraph) return null;
    if (event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey && EDITING_KEYS.has(event.code)) return null;
  }
  const pressed: KeyChord = { ctrl: event.ctrlKey, alt: event.altKey, shift: event.shiftKey, meta: event.metaKey, code: event.code };
  return bindings.find((binding) => sameChord(binding.chord, pressed)) ?? null;
}
