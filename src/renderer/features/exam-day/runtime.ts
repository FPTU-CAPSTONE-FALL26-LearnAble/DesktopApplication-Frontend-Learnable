import { toast } from "@/shared/ui/primitives/sonner";
import { getScheduleStatus, listTodaySchedules } from "@/api/testDay";
import { useAuthStore } from "@/features/auth";
import { createTestDayController } from "./machine/controller";
import { createCheckOutWatcher } from "./machine/checkOut";
import { EntryReviewRequired } from "./machine/errors";
import type { TestDayPorts } from "./machine/types";
import { testDayStore } from "./store/testDayStore";
import { admitSchedule } from "@/api/admission";
import { testDay } from "@/strings";
import { openAdmittedAttempt } from "@/api/attempt";
import { acceptActivityConsent, getActivityPolicy } from "@/api/activity";
import { acceptRecordingConsent, getRecordingPolicy } from "@/api/recording";
import { installGestureConfiguration, installedGestureConfiguration, readLatestGestureConfiguration } from "./gestureSetup";
import { clearUserShortcuts, loadUserShortcuts } from "./userShortcuts";
import { clearResumeDevices, saveResumeDevices, savedResumeDevices } from "./resumeDevices";
import { examChoiceId } from "@shared/domain/enrollment";
import type { CameraRule } from "@shared/domain/devices";
import { cameraRuleOf } from "@shared/domain/recording";

/** Real schedule discovery and authoritative status polling; signed admission stays required. */
export const realTestDayPorts: TestDayPorts = {
  async protectedAdmission(scheduleId, preflightId) {
    const user = useAuthStore.getState().user;
    if (!user) throw new Error("Sign in required");
    const selected = testDayStore.getState().state.context.enrollment;
    if (selected?.scheduleId !== scheduleId) throw new Error("Admission scope mismatch");
    const current = await window.learnable?.lockdown?.getState();
    const existing = current?.admission;
    const live = current?.phase === "Active" || current?.phase === "Suspended";
    // Main admitted the student to the attempt itself. Nothing in the renderer can start an attempt.
    const reusable = existing && live && existing.schemaVersion === 2 && existing.scheduleId === scheduleId
      && current.candidateId === user.id && existing.candidateId === user.id && existing.lockdownId === current.lockdownId;
    if (!reusable && !preflightId) throw new EntryReviewRequired();
    // A failed ordinary read must not try to arm an already admitted desktop again.
    const admitted = reusable ? existing : await admitSchedule(preflightId!, scheduleId);
    if (admitted.candidateId !== user.id) throw new Error("Admission scope mismatch");
    const attempt = await openAdmittedAttempt(admitted, selected.examName);
    // Main re-reads the attempt itself: it refuses a different attempt and accepts a later deadline only as an extension.
    const checked = await window.learnable?.lockdown?.reconcileAttempt({ requestId: crypto.randomUUID(), lockdownId: admitted.lockdownId });
    if (!checked?.ok) throw new Error("Attempt could not be reconciled with the admission");
    return attempt;
  },
  api: { listTodaySchedules, getScheduleStatus, getActivityPolicy, acceptActivityConsent, getRecordingPolicy, acceptRecordingConsent },
  gestures: { latest: readLatestGestureConfiguration, installed: installedGestureConfiguration, install: installGestureConfiguration },
  resume: {
    savedDevices: scheduleId => savedResumeDevices(useAuthStore.getState().user?.id, scheduleId),
    saveDevices: (scheduleId, result) => saveResumeDevices(useAuthStore.getState().user?.id, scheduleId, result),
    clearDevices: scheduleId => clearResumeDevices(useAuthStore.getState().user?.id, scheduleId),
  },
};

/** Controller dùng chung của app, gắn với `testDayStore`. */
export const testDayController = createTestDayController({
  ports: realTestDayPorts,
  dispatch: (event) => testDayStore.getState().dispatch(event),
  getState: () => testDayStore.getState().state,
});
/** After submission: waits for the lecturer's check-out, on the receipt and on the ended screen. */
export const checkOutWatcher = createCheckOutWatcher({
  ports: realTestDayPorts,
  dispatch: (event) => testDayStore.getState().dispatch(event),
  getState: () => testDayStore.getState().state,
});
export const retryProtectedEntry = (preflightId: string) => testDayController.retryStart(preflightId);

/**
 * Whether the selected exam may be taken without a working camera, read from its recording policy for the device
 * check (TD-04). Rejects when no exam is selected or the policy cannot be read.
 */
export async function readCameraRule(signal?: AbortSignal): Promise<CameraRule> {
  const selected = testDayStore.getState().state.context.enrollment;
  if (!selected) throw new Error("No exam selected");
  return cameraRuleOf(await getRecordingPolicy(examChoiceId(selected), signal));
}

useAuthStore.subscribe((state, previous) => {
  if (previous.user !== null && state.user === null) testDayController.signOut();
  // The student's own keyboard shortcuts follow whoever is signed in, a restored sign-in included.
  if (state.user?.id !== previous.user?.id) {
    if (state.user) void loadUserShortcuts(state.user.id); else clearUserShortcuts();
  }
});
{
  const user = useAuthStore.getState().user;
  if (user) void loadUserShortcuts(user.id);
}

/** Đăng xuất hẳn: xóa token + người dùng, đưa luồng về TD-01. */
export async function signOutAll(): Promise<void> {
  try {
    await useAuthStore.getState().logout();
    testDayController.signOut();
  } catch {
    toast.error(testDay.signOutFailed);
  }
}
