import { useEffect, useMemo, useRef } from "react";
import type { UserShortcut } from "@shared/contracts/userShortcuts";
import type { GestureAction } from "@shared/domain/gestures";
import { matchShortcut, userShortcutBindings, type ShortcutAction } from "@/lib/keymap/userShortcuts";
import { moveFocus } from "@/lib/accessibility/focusOrder";
import { applyGestureAction, readFocusedContent, type GestureTarget } from "../gestures/actions";

/** The open question's recorded audio, as far as a shortcut needs it. */
export interface ShortcutAudio {
  playing: unknown;
  play: () => Promise<void> | void;
  stop: () => void;
}

/** Shortcuts that answer or move between questions do what the matching gesture does. */
const AS_GESTURE: Partial<Record<ShortcutAction, GestureAction>> = {
  nextQuestion: "next", prevQuestion: "prev", optionA: "optionA", optionB: "optionB", optionC: "optionC", optionD: "optionD",
};

/** Activating these with a shortcut is what Enter or Space would do on them. */
const ACTIVATABLE = "button, a[href], summary, input[type=checkbox], input[type=radio], [role=button], [role=link], [role=checkbox], [role=radio], [role=switch], [role=tab], [role=menuitem], [role=option]";

/**
 * The student's own keyboard shortcuts (FR-52) during a live attempt. A matching key press is taken from the page
 * before anything else sees it, so the student's choice wins over the player's built-in keys (Ctrl+5 replay, Ctrl+Enter
 * run). Answering and moving between questions act only while `blocked` is false, like gestures; reading, audio and
 * moving or activating focus always work, as Tab and Enter do. A held key acts once.
 */
export function useAttemptShortcuts({ shortcuts, enabled, blocked, target, audio }: {
  shortcuts: readonly UserShortcut[];
  /** False once the attempt is submitted. */
  enabled: boolean;
  blocked: boolean;
  target: GestureTarget;
  audio: ShortcutAudio;
}) {
  const bindings = useMemo(() => userShortcutBindings(shortcuts), [shortcuts]);
  // The listener stays attached; it always reads the latest state.
  const latest = useRef({ blocked, target, audio });
  latest.current = { blocked, target, audio };

  useEffect(() => {
    if (!enabled || !bindings.length) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const binding = matchShortcut(bindings, {
        code: event.code, ctrlKey: event.ctrlKey, altKey: event.altKey, shiftKey: event.shiftKey, metaKey: event.metaKey,
        target: event.target, altGraph: event.getModifierState?.("AltGraph"),
      });
      if (!binding) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) perform(binding.action, latest.current);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [enabled, bindings]);
}

function perform(action: ShortcutAction, { blocked, target, audio }: { blocked: boolean; target: GestureTarget; audio: ShortcutAudio }) {
  const gesture = AS_GESTURE[action];
  if (gesture) { if (!blocked) applyGestureAction(gesture, target); return; }
  switch (action) {
    case "read": readFocusedContent(); return;
    case "toggleAudio": if (audio.playing) audio.stop(); else void audio.play(); return;
    case "nextItem": moveFocus(1); return;
    case "prevItem": moveFocus(-1); return;
    case "activate": {
      const focused = document.activeElement;
      // Submitting is never one key press: the submit button opens its confirmation, which needs its own answer.
      if (focused instanceof HTMLElement && focused.matches(ACTIVATABLE) && !focused.matches(":disabled")) focused.click();
      return;
    }
  }
}
