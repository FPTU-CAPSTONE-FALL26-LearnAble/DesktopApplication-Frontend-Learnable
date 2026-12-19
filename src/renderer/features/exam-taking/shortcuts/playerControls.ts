import type { UserShortcut } from "@shared/contracts/userShortcuts";
import type { GestureSettings } from "@shared/domain/gestures";
import type { PlayerControls } from "@/shared/ui/patterns/exam/AssessmentPlayerOptions";
import { userShortcutBindings, type KeyChord } from "@/lib/keymap/userShortcuts";
import { examPlayer } from "@/strings";
import { TIME_KEY } from "../player/useScreenKeys";

const t = examPlayer.controls;

/** A built-in key's label: a key of `t`, read when the list is built, so it is in the interface language of the moment. */
type LabelKey = "replayAudio" | "timeLeft" | "playEveryRecording" | "playOptionRecording" | "chooseHeardOption" | "nextQuestionKey" | "previousQuestionKey" | "stopRecording" | "submitExam" | "showList" | "toggleGestures";

/** The player's own keys that are always on, unless the student bound the same keys to something else. */
const BUILT_IN: { chord: KeyChord; label: LabelKey }[] = [
  { chord: { ctrl: true, alt: false, shift: false, meta: false, code: "Digit5" }, label: "replayAudio" },
  { chord: { ctrl: true, alt: false, shift: true, meta: false, code: "Digit5" }, label: "playEveryRecording" },
  { chord: TIME_KEY, label: "timeLeft" },
  // Ctrl+1 … Ctrl+4, listed once; "OptionDigits" is a display name only, never a key the browser reports.
  { chord: { ctrl: true, alt: false, shift: false, meta: false, code: "OptionDigits" }, label: "playOptionRecording" },
  { chord: { ctrl: true, alt: false, shift: false, meta: false, code: "Enter" }, label: "chooseHeardOption" },
  { chord: { ctrl: true, alt: false, shift: false, meta: false, code: "ArrowRight" }, label: "nextQuestionKey" },
  { chord: { ctrl: true, alt: false, shift: false, meta: false, code: "ArrowLeft" }, label: "previousQuestionKey" },
  { chord: { ctrl: false, alt: false, shift: false, meta: false, code: "Escape" }, label: "stopRecording" },
  { chord: { ctrl: true, alt: false, shift: true, meta: false, code: "Enter" }, label: "submitExam" },
  { chord: { ctrl: false, alt: false, shift: false, meta: false, code: "F1" }, label: "showList" },
];

/** Act only on a choice question: not listed for a paper without one. */
const QUESTION_KEYS = new Set<LabelKey>(["nextQuestionKey", "previousQuestionKey"]);

/** Listed only where gesture input can be used at all, so it never names a key that does nothing. */
export const GESTURE_KEY_CHORD: KeyChord = { ctrl: false, alt: true, shift: false, meta: false, code: "KeyG" };
const GESTURE_KEY: { chord: KeyChord; label: LabelKey } = { chord: GESTURE_KEY_CHORD, label: "toggleGestures" };

/** "Ctrl+Shift+KeyN" as the keys the student holds: ["Ctrl", "Shift", "N"]. */
export function keyNames(chord: KeyChord): string[] {
  const keys: string[] = [];
  if (chord.ctrl) keys.push(t.modifiers.ctrl);
  if (chord.alt) keys.push(t.modifiers.alt);
  if (chord.shift) keys.push(t.modifiers.shift);
  if (chord.meta) keys.push(t.modifiers.meta);
  keys.push(t.keys[chord.code] ?? chord.code.replace(/^(Key|Digit)/, ""));
  return keys;
}

const sameChord = (a: KeyChord, b: KeyChord) =>
  a.code === b.code && a.ctrl === b.ctrl && a.alt === b.alt && a.shift === b.shift && a.meta === b.meta;

/**
 * What Options → Keyboard and gestures lists for this attempt: the student's own shortcuts the desktop honours, then the
 * player's built-in keys, and the gestures in force. Built from the same settings the shortcut and gesture hooks apply,
 * so it never lists a control that does nothing.
 */
export function playerControls({ shortcuts, gestures, gesturesUsable, gestureMode, choiceQuestions = true }: {
  shortcuts: readonly UserShortcut[];
  gestures: GestureSettings;
  /** The device check found a camera and gesture recognition works on this computer. */
  gesturesUsable: boolean;
  gestureMode: "keyboard" | "gesture";
  /** The paper has a choice question: only there do Ctrl+Right / Ctrl+Left move between questions. */
  choiceQuestions?: boolean;
}): PlayerControls {
  const own = userShortcutBindings(shortcuts);
  const gestureKey = gestures.enabled && gesturesUsable ? [GESTURE_KEY] : [];
  const keyboard = [
    ...own.map(({ chord, action }) => ({ action: t.shortcutActions[action], keys: keyNames(chord) })),
    ...[...BUILT_IN, ...gestureKey].filter(({ label }) => choiceQuestions || !QUESTION_KEYS.has(label)).map(({ chord, label }) => ({ chord, label: t[label] })).filter(({ chord }) => !own.some(binding => sameChord(binding.chord, chord)))
      .map(({ chord, label }) => ({ action: label, keys: keyNames(chord) })),
  ];
  const bound = Object.entries(gestures.bindings).filter(([, action]) => action !== undefined) as [keyof typeof t.gestures, keyof typeof t.gestureActions][];
  const notes: string[] = [];
  if (gestures.enabled && bound.length) {
    if (!gesturesUsable) notes.push(t.gesturesUnavailable);
    else if (gestureMode === "keyboard") notes.push(t.gesturesSwitchedOff);
  }
  return {
    keyboard,
    gestures: gestures.enabled && bound.length
      ? [...bound.map(([gesture, action]) => ({ action: t.gestureActions[action], gesture: t.gestures[gesture] })), t.submitHold]
      : null,
    notes,
  };
}
