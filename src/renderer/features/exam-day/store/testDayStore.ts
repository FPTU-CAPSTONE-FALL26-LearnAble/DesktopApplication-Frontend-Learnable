import { createStore, useStore } from "zustand";
import { reduce } from "../machine/testDayMachine";
import { initialState, type Event, type MachineState } from "../machine/types";

/**
 * Trạng thái luồng ngày thi sống qua các route (TD-01 → TD-05), nên nằm trong
 * store chứ không trong state của từng màn. KHÔNG persist: sau khi mở lại app,
 * máy dựng lại từ server (danh sách ca + trạng thái) — server là nguồn sự thật,
 * và không bao giờ cất nội dung đề xuống máy (BR-01).
 */
export interface TestDayStore {
  state: MachineState;
  dispatch: (event: Event) => void;
}

export function createTestDayStore(initial: MachineState = initialState) {
  return createStore<TestDayStore>()((set) => ({
    state: initial,
    dispatch: (event) => set((s) => ({ state: reduce(s.state, event) })),
  }));
}

export type TestDayStoreApi = ReturnType<typeof createTestDayStore>;

export const testDayStore = createTestDayStore();

export function useTestDayState<T>(selector: (state: MachineState) => T): T {
  return useStore(testDayStore, (s) => selector(s.state));
}

/**
 * From starting the exam until it ends: `starting`, then `inExam`, which also covers the submission receipt. Screens
 * that must not be rendered again from scratch meanwhile (the interface language is locked) follow this.
 */
export const isExamUnderway = (state: MachineState): boolean => state.step === "starting" || state.step === "inExam";

/** Calls `listener` now and whenever the exam starts or ends being under way. */
export function watchExamUnderway(listener: (underway: boolean) => void): () => void {
  let last = isExamUnderway(testDayStore.getState().state);
  listener(last);
  return testDayStore.subscribe(({ state }) => {
    const underway = isExamUnderway(state);
    if (underway === last) return;
    last = underway;
    listener(underway);
  });
}
