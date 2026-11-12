import { toast } from "@/shared/ui/primitives/sonner";
import { getScheduleStatus, getEnrollmentStatus, isNotStartable, listTodaySchedules, reportDeviceCheck, startEnrollment } from "@/api/testDay";
import { useAuthStore } from "@/features/auth";
import { serverClock } from "@/lib/time/serverClock";
import { createTestDayController } from "./machine/controller";
import type { TestDayPorts } from "./machine/types";
import { resumeStore, testDayStore } from "./store/testDayStore";
import { admitProtected, admitSchedule } from "@/api/admission";
import { openAdmittedAttempt } from "@/api/attempt";

/** Real schedule discovery and authoritative status polling; signed admission stays required. */
export const realTestDayPorts: TestDayPorts = {
  async protectedAdmission(id, preflightId) {
    const user = useAuthStore.getState().user;
    if (!user) throw new Error("Sign in required");
    const selected = testDayStore.getState().state.context.enrollment;
    const scheduleId = selected?.scheduleId;
    const current = await window.learnable?.lockdown?.getState();
    const existing = current?.admission;
    const live = current?.phase === "Active" || current?.phase === "Suspended";
    if (scheduleId) {
      // Backend schedule: main admitted the student to the attempt itself. Nothing in the renderer can start an attempt.
      const reusable = existing && live && existing.schemaVersion === 2 && existing.scheduleId === scheduleId
        && current.candidateId === user.id && existing.candidateId === user.id && existing.lockdownId === current.lockdownId;
      if (!reusable && !preflightId) throw new Error("Review and acknowledge the exam rules before entry");
      // A failed ordinary read must not try to arm an already admitted desktop again.
      const admitted = reusable ? existing : await admitSchedule(preflightId!, scheduleId);
      if (admitted.candidateId !== user.id) throw new Error("Admission scope mismatch");
      const session = await openAdmittedAttempt(admitted, selected?.examName);
      // Main re-reads the attempt itself: it refuses a different attempt and accepts a later deadline only as an extension.
      const checked = await window.learnable?.lockdown?.reconcileAttempt({ requestId: crypto.randomUUID(), lockdownId: admitted.lockdownId });
      if (!checked?.ok) throw new Error("Attempt could not be reconciled with the admission");
      return session;
    }
    const reusable = existing && live && current.candidateId === user.id && current.examId === id
      && existing.candidateId === user.id && existing.examId === id && existing.lockdownId === current.lockdownId;
    if (!reusable && !preflightId) throw new Error("Review and acknowledge signed policy before entry");
    const admission = reusable ? existing : await admitProtected(preflightId!);
    if (admission.examId !== id || admission.candidateId !== user.id) throw new Error("Admission scope mismatch");
    return { sessionId: admission.sessionId, examName: testDayStore.getState().state.context.enrollment?.examName ?? id, durationMinutes: Math.ceil((admission.deadline - admission.serverTime) / 60000), endsAt: new Date(admission.deadline).toISOString(), serverTime: new Date(admission.serverTime).toISOString() };
  },
  api: { listTodaySchedules, getScheduleStatus, getEnrollmentStatus, reportDeviceCheck, startEnrollment, isNotStartable },
  events: { subscribe: () => () => {} },
  clock: serverClock,
};

/** Controller dùng chung của app, gắn với `testDayStore`. */
export const testDayController = createTestDayController({
  ports: realTestDayPorts,
  dispatch: (event) => testDayStore.getState().dispatch(event),
  getState: () => testDayStore.getState().state,
});
export const retryProtectedEntry = (preflightId: string) => testDayController.retryStart(preflightId);

useAuthStore.subscribe((state, previous) => {
  if (previous.user !== null && state.user === null) testDayController.signOut();
});

/** Đăng xuất hẳn: xóa token + người dùng, đưa luồng về TD-01. */
export async function signOutAll(): Promise<void> {
  try {
    await useAuthStore.getState().logout();
    testDayController.signOut();
  } catch {
    const message = "Unable to clear secure sign-in storage. Please try signing out again.";
    toast.error(message);
  }
}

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
