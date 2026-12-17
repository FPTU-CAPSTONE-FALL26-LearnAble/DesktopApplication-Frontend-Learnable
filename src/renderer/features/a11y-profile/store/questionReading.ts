import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { createJSONStorage, persist } from "zustand/middleware";

interface QuestionReadingStore {
  /**
   * Whether a choice question reads itself through when it opens. `null` until the student chooses: then it follows
   * whether a screen reader is running, so a screen-reader user hears each question without asking.
   */
  readOnOpen: boolean | null;
  setReadOnOpen: (on: boolean) => void;
}

/**
 * Kept on this computer like the action sounds: the exam service has no field for it, and the accessibility settings
 * are reset from the student's saved preferences when the app starts.
 */
export const questionReadingStore = createStore<QuestionReadingStore>()(
  persist(
    (set) => ({ readOnOpen: null, setReadOnOpen: (readOnOpen) => set({ readOnOpen }) }),
    {
      name: "learnable.questionReading",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ readOnOpen }) => ({ readOnOpen }),
    },
  ),
);

export function useQuestionReading<T>(selector: (state: QuestionReadingStore) => T): T {
  return useStore(questionReadingStore, selector);
}
