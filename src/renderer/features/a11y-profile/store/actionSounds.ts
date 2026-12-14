import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { createJSONStorage, persist } from "zustand/middleware";
import { cues, type Timbre } from "@/lib/audio/cues";

export const ACTION_SOUND_STYLES = ["soft", "bright", "square"] as const satisfies readonly Timbre[];

export interface ActionSoundSettings {
  /** Short tones with each spoken confirmation. On by default: the SRS promises audio confirmation of every action. */
  enabled: boolean;
  /** 0..1 */
  volume: number;
  style: Timbre;
}

export const DEFAULT_ACTION_SOUNDS: ActionSoundSettings = { enabled: true, volume: 0.6, style: "soft" };

interface ActionSoundsStore extends ActionSoundSettings {
  set: (patch: Partial<ActionSoundSettings>) => void;
}

/**
 * Kept apart from the accessibility settings on purpose: those are reset from the student's saved preferences when the
 * app starts, and the exam service has no field for sounds, so a choice made on this computer would be lost.
 */
export const actionSoundsStore = createStore<ActionSoundsStore>()(
  persist(
    (set) => ({ ...DEFAULT_ACTION_SOUNDS, set: (patch) => set(patch) }),
    {
      name: "learnable.actionSounds",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ enabled, volume, style }) => ({ enabled, volume, style }),
    },
  ),
);

export function useActionSounds<T>(selector: (state: ActionSoundsStore) => T): T {
  return useStore(actionSoundsStore, selector);
}

/** Keeps the tone player in step with the saved choice. Returns the function that stops. */
export function startActionSounds(): () => void {
  const apply = ({ enabled, volume, style }: ActionSoundSettings) => cues.configure({ enabled, volume, timbre: style });
  apply(actionSoundsStore.getState());
  return actionSoundsStore.subscribe(apply);
}
