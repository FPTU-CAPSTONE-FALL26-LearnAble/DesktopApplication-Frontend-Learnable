import {
  getEnrollmentStatus,
  isNotStartable,
  listTodayEnrollments,
  reportDeviceCheck,
  startEnrollment,
} from "@/api/testDay";
import { enrollmentEvents } from "@/lib/realtime";
import { serverClock } from "@/lib/time/serverClock";
import { createTestDayController } from "./machine/controller";
import type { TestDayPorts } from "./machine/types";
import { resumeStore, testDayStore } from "./store/testDayStore";

/** Port thật: API ngày thi + realtime (socket → polling) + đồng hồ server. */
export const realTestDayPorts: TestDayPorts = {
  api: { listTodayEnrollments, getEnrollmentStatus, reportDeviceCheck, startEnrollment, isNotStartable },
  events: enrollmentEvents,
  clock: serverClock,
};

/** Controller dùng chung của app, gắn với `testDayStore`. */
export const testDayController = createTestDayController({
  ports: realTestDayPorts,
  dispatch: (event) => testDayStore.getState().dispatch(event),
  getState: () => testDayStore.getState().state,
});

// Nhớ phiên đang thi để vào lại sau crash / tải lại (UC-18); quên khi đăng xuất.
testDayStore.subscribe(({ state }, { state: prev }) => {
  if (state === prev) return;
  const sessionId = state.context.session?.sessionId ?? state.context.sessionId;
  const enrollmentId = state.context.enrollment?.enrollmentId;
  if (state.step === "inExam" && sessionId && enrollmentId) {
    resumeStore.getState().remember(enrollmentId, sessionId);
  } else if (state.step === "signIn" && prev.step !== "signIn") {
    resumeStore.getState().clear();
  }
});
