import { createStore, useStore } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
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
 * Phần nhỏ cần nhớ qua lần tải lại trang / crash: phiên đang thi, để màn thi
 * (P5) tự nạp lại thay vì đọc `location.state` (UC-18). Chỉ là id.
 */
interface ResumeStore {
  enrollmentId: string | null;
  sessionId: string | null;
  remember: (enrollmentId: string, sessionId: string) => void;
  clear: () => void;
}

export const resumeStore = createStore<ResumeStore>()(
  persist(
    (set) => ({
      enrollmentId: null,
      sessionId: null,
      remember: (enrollmentId, sessionId) => set({ enrollmentId, sessionId }),
      clear: () => set({ enrollmentId: null, sessionId: null }),
    }),
    {
      name: "learnable.testDay.resume",
      storage: createJSONStorage(() => localStorage),
      partialize: ({ enrollmentId, sessionId }) => ({ enrollmentId, sessionId }),
    },
  ),
);
