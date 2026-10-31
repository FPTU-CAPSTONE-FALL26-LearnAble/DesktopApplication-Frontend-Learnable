import { toast } from "@/shared/ui/primitives/sonner";
import { getEnrollmentStatus, isNotStartable, listTodayEnrollments, reportDeviceCheck, startEnrollment } from "@/api/testDay";
import { createEnrollmentEvents, createBrowserSocketConnector } from "@/lib/realtime";
const enrollmentEvents = createEnrollmentEvents({ socket: createBrowserSocketConnector(), fetchStatus: getEnrollmentStatus });
import { useAuthStore } from "@/features/auth";
import { announce } from "@/shared/a11y/announcer";
import { testDay } from "./strings";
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

/** Đăng xuất hẳn: xóa token + người dùng, đưa luồng về TD-01. */
export async function signOutAll(): Promise<void> {
  try {
    await useAuthStore.getState().logout();
    testDayController.signOut();
  } catch {
    const message = "Unable to clear secure sign-in storage. Please try signing out again.";
    toast.error(message);
    announce(message, { assertive: true });
  }
}

// Nhớ phiên đang thi để vào lại sau crash / tải lại (UC-18); quên khi đăng xuất.
testDayStore.subscribe(({ state }, { state: prev }) => {
  if (state === prev) return;
  const sessionId = state.context.session?.sessionId ?? state.context.sessionId;
  const enrollmentId = state.context.enrollment?.enrollmentId;
  if (state.step === "inExam" && sessionId && enrollmentId) {
    resumeStore.getState().remember(enrollmentId, sessionId);
    // Announce an acknowledged new session, not recovery of an existing one.
    if (prev.step === "starting" && prev.context.sessionId === null && state.context.session) {
      announce(testDay.start.msg13(state.context.session.durationMinutes), { assertive: true });
    }
  } else if (state.step === "signIn" && prev.step !== "signIn") {
    resumeStore.getState().clear();
  }
});
