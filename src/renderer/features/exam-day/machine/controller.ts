import type { DeviceResult, Event, MachineState, TestDayPorts } from "./types";
import { examChoiceId, type EnrollmentStatus } from "@shared/domain/enrollment";
import { examSessionSchema } from "@shared/contracts/exam";

export interface TestDayController {
  signedIn(): Promise<void>;
  retryLoad(): Promise<void>;
  refreshSchedules(): Promise<void>;
  confirmExam(choiceId: string): Promise<void>;
  chooseAnother(): void;
  devicesDone(result: DeviceResult): Promise<void>;
  /** Recovery only: reconcile an existing attempt before retrying admission. */
  retryStart(preflightId?: string): Promise<void>;
  signOut(): void;
  dispose(): void;
}

/** Owns admission side effects; views never trigger a normal Start request. */
export function createTestDayController(opts: {
  ports: TestDayPorts;
  dispatch: (event: Event) => void;
  getState: () => MachineState;
}): TestDayController {
  const { ports, dispatch, getState } = opts;
  let unsubscribe: (() => void) | null = null;
  let subscribedId: string | null = null;
  let generation = 0;
  let disposed = false;
  type Scope = { generation: number; id: string };
  let admission: { scope: Scope; promise: Promise<void> } | null = null;
  let report: { scope: Scope; promise: Promise<void> } | null = null;
  let scheduled: Promise<void> | null = null;

  const stopEvents = () => { unsubscribe?.(); unsubscribe = null; subscribedId = null; };
  const invalidate = () => { generation++; stopEvents(); admission = null; report = null; scheduled = null; };
  const scope = (): Scope | null => {
    const selected = getState().context.enrollment;
    const id = selected ? examChoiceId(selected) : null;
    return id ? { generation, id } : null;
  };
  const active = (s: Scope) => !disposed && s.generation === generation
    && Boolean(getState().context.enrollment && examChoiceId(getState().context.enrollment!) === s.id)
    && !["signIn", "ended", "inExam"].includes(getState().step);
  const eligible = () => {
    const { context } = getState();
    return Boolean(context.enrollment && context.deviceResult && context.status?.examOpen
      && context.status.status === "devicesChecked" && !context.status.shiftEnded);
  };

  function send(event: Event) {
    dispatch(event);
    if (getState().step === "ended") invalidate();
    else if (getState().step === "inExam") stopEvents();
  }

  function scheduleAdmission(): Promise<void> {
    if (disposed || getState().step !== "ready" || !eligible()) return Promise.resolve();
    if (scheduled) return scheduled;
    const epoch = generation;
    // Coalesce opening and terminal events emitted by the same polling batch.
    const pending = Promise.resolve().then(async () => {
      if (epoch === generation && getState().step === "ready" && eligible()) await admit(false);
    });
    scheduled = pending;
    void pending.then(() => { if (scheduled === pending) scheduled = null; });
    return pending;
  }

  function applyStatus(status: EnrollmentStatus) {
    send({ type: "STATUS_LOADED", status });
  }

  async function reconcile(s: Scope): Promise<boolean> {
    const status = await readStatus(s.id);
    if (!active(s) || getState().step !== "starting") return false;
    if (status.status === "inProgress" && !status.sessionId?.trim()) throw new Error("Missing exam session identity");
    applyStatus(status);
    const pending = active(s) && getState().step === "starting";
    if (pending && !eligible()) throw new Error("Admission prerequisites are unconfirmed");
    return pending;
  }

  function admit(recoverFirst: boolean, preflightId?: string): Promise<void> {
    const s = scope();
    if (!s || !active(s)) return Promise.resolve();
    if (admission?.scope.generation === s.generation && admission.scope.id === s.id) return admission.promise;
    if (recoverFirst ? getState().step !== "startError" : getState().step !== "ready" || !eligible()) return Promise.resolve();
    send({ type: "START_REQUESTED" });
    const pending = (async () => {
      try {
        if (ports.protectedAdmission) {
          const session = examSessionSchema.parse(await ports.protectedAdmission(s.id, preflightId));
          if (active(s) && getState().step === "starting") send({ type: "START_OK", session });
          return;
        }
        if (recoverFirst && !await reconcile(s)) return;
        if (!active(s) || getState().step !== "starting") return;
        try {
          const response = await ports.api.startEnrollment(s.id);
          if (!active(s) || getState().step !== "starting") return;
          const session = examSessionSchema.parse(response);
          if (!session.sessionId.trim()) throw new Error("Missing exam session identity");
          send({ type: "START_OK", session });
        } catch (error) {
          if (!active(s) || getState().step !== "starting") return;
          // A dropped response may have created a session. Never blindly POST again.
          const notStartable = ports.api.isNotStartable(error);
          try { await reconcile(s); } catch { /* Keep admission in visible recovery. */ }
          if (active(s) && getState().step === "starting") send({ type: "START_FAILED", notStartable });
        }
      } catch {
        if (active(s) && getState().step === "starting") send({ type: "START_FAILED", notStartable: false });
      }
    })();
    admission = { scope: s, promise: pending };
    void pending.then(() => { if (admission?.promise === pending) admission = null; });
    return pending;
  }

  function readStatus(id: string): Promise<EnrollmentStatus> {
    if (getState().context.enrollment?.scheduleId) {
      // Ticket 03 supplies the authoritative entry adapter. Never route a schedule as an enrollment.
      if (!ports.api.getScheduleStatus) return Promise.reject(new Error("Schedule entry status is unavailable"));
      return ports.api.getScheduleStatus(id);
    }
    return ports.api.getEnrollmentStatus(id);
  }

  async function loadStatus(): Promise<void> {
    const s = scope();
    if (!s) return;
    if (getState().context.enrollment?.scheduleId && !ports.api.getScheduleStatus) {
      send({ type: "ENTRY_UNAVAILABLE" });
      return;
    }
    try {
      const status = await readStatus(s.id);
      if (!active(s)) return;
      applyStatus(status);
      if (!active(s)) return;
      if (subscribedId !== s.id) {
        stopEvents(); subscribedId = s.id;
        const stop = ports.events.subscribe(s.id, status, (event) => {
          if (!active(s)) return;
          send(event);
          void scheduleAdmission();
        });
        if (active(s) && subscribedId === s.id) unsubscribe = stop;
        else stop();
      }
      await scheduleAdmission();
    } catch {
      if (active(s)) send({ type: "LOAD_FAILED" });
    }
  }

  async function loadEnrollments(): Promise<void> {
    const epoch = generation;
    try {
      const enrollments = await ports.api.listTodaySchedules();
      if (disposed || generation !== epoch || getState().step !== "loading") return;
      send({ type: "ENROLLMENTS_LOADED", enrollments, now: ports.clock.now() });
    } catch {
      if (!disposed && epoch === generation) send({ type: "LOAD_FAILED" });
      return;
    }
    if (getState().step === "loading" && getState().context.enrollment) await loadStatus();
  }

  return {
    async signedIn() { invalidate(); disposed = false; send({ type: "SIGNED_IN" }); await loadEnrollments(); },
    async refreshSchedules() {
      if (!["confirmExam", "noExam"].includes(getState().step)) return;
      invalidate(); send({ type: "SCHEDULES_REQUESTED" }); await loadEnrollments();
    },
    async retryLoad() {
      if (getState().step !== "loading" || getState().context.error !== "load") return;
      send({ type: "LOAD_RETRIED" });
      if (getState().context.enrollment) await loadStatus(); else await loadEnrollments();
    },
    async confirmExam(id) {
      if (getState().step !== "confirmExam") return;
      const selected = getState().context.enrollments.find(exam => examChoiceId(exam) === id);
      if (!selected) return;
      invalidate();
      send(selected.enrollmentId === null ? { type: "SCHEDULE_CONFIRMED", scheduleId: selected.scheduleId } : { type: "EXAM_CONFIRMED", enrollmentId: selected.enrollmentId });
      if (getState().step === "loading") await loadStatus();
    },
    chooseAnother() {
      const before = getState().step;
      send({ type: "CHOOSE_ANOTHER" });
      if (before !== getState().step) invalidate();
    },
    devicesDone(result) {
      const s = scope();
      if (!s || !active(s) || getState().step !== "devices") return Promise.resolve();
      if (report?.scope.generation === s.generation && report.scope.id === s.id) return report.promise;
      const pending = (async () => {
        try {
          const { cameraOk, gestureAvailable, audioOk } = result;
          const { flagged } = await ports.api.reportDeviceCheck(s.id, { cameraOk, gestureAvailable, audioOk });
          if (!active(s) || getState().step !== "devices") return;
          send({ type: "DEVICES_DONE", result, flagged });
          await scheduleAdmission();
        } catch {
          if (active(s) && getState().step === "devices") send({ type: "DEVICE_REPORT_FAILED" });
        }
      })();
      report = { scope: s, promise: pending };
      void pending.then(() => { if (report?.promise === pending) report = null; });
      return pending;
    },
    retryStart: preflightId => admit(true, preflightId),
    signOut() { invalidate(); send({ type: "SIGNED_OUT" }); },
    dispose() { disposed = true; invalidate(); },
  };
}
