import type { DeviceResult, Event, MachineState, TestDayPorts } from "./types";
import { examChoiceId, type EnrollmentStatus } from "@shared/domain/enrollment";
import { examSessionSchema } from "@shared/contracts/exam";
import { permitsAdmission, type EntryStatus } from "@shared/domain/entry-status";

function isEligibleChoice(status: EntryStatus) {
  return !["Draft", "Closed", "Cancelled"].includes(status.scheduleStatus)
    && (status.state === "NotCheckedIn"
      || (status.state === "WaitingForOpen" && status.canEnterWaitingRoom)
      || permitsAdmission(status));
}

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
  let statusAbort: AbortController | null = null;
  let poll: ReturnType<typeof setTimeout> | null = null;

  const stopEvents = () => {
    unsubscribe?.(); unsubscribe = null; subscribedId = null;
    statusAbort?.abort(); statusAbort = null;
    if (poll !== null) clearTimeout(poll);
    poll = null;
  };
  const invalidate = () => {
    generation++; stopEvents(); admission = null; report = null; scheduled = null;
    if (getState().context.confirmingId) dispatch({ type: "CONFIRMATION_CANCELLED" });
  };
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
    if (context.enrollment?.scheduleId) {
      const entry = context.entryStatus;
      return Boolean(context.deviceResult?.audioOk && entry && permitsAdmission(entry));
    }
    return Boolean(context.enrollment && context.deviceResult && context.status?.examOpen
      && context.status.status === "devicesChecked" && !context.status.shiftEnded);
  };

  function scheduleStatusPoll(s: Scope) {
    if (active(s) && getState().context.enrollment?.scheduleId && getState().context.error !== "load" && poll === null && !statusAbort) {
      poll = setTimeout(() => { poll = null; void loadStatus(); }, 5000);
    }
  }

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
        if (recoverFirst && getState().context.enrollment?.scheduleId) {
          if (!ports.api.getScheduleStatus) throw new Error("Entry unavailable");
          stopEvents();
          const abort = new AbortController(); statusAbort = abort;
          let status;
          try { status = await ports.api.getScheduleStatus(s.id, undefined, abort.signal); }
          finally { if (statusAbort === abort) statusAbort = null; }
          if (!active(s) || abort.signal.aborted) return;
          send({ type: "ENTRY_STATUS_LOADED", status });
          if (getState().step !== "starting" || !eligible()) return;
        }
        if (ports.protectedAdmission) {
          const session = examSessionSchema.parse(await ports.protectedAdmission(s.id, preflightId));
          if (active(s) && getState().step === "starting") send({ type: "START_OK", session });
          return;
        }
        // Ordinary contracts cannot establish signed admission. Never fall back to unsigned start.
        if (getState().context.enrollment?.scheduleId) throw new Error("Signed admission required");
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
    void pending.then(() => {
      if (admission?.promise === pending) admission = null;
      scheduleStatusPoll(s);
    });
    return pending;
  }

  function readStatus(id: string): Promise<EnrollmentStatus> {
    return ports.api.getEnrollmentStatus(id);
  }

  async function loadStatus(): Promise<void> {
    const s = scope();
    if (!s) return;
    if (getState().context.enrollment?.scheduleId && ports.api.getScheduleStatus) {
      statusAbort?.abort();
      const abort = new AbortController(); statusAbort = abort;
      try {
        const status = await ports.api.getScheduleStatus(s.id, undefined, abort.signal);
        if (!active(s) || abort.signal.aborted) return;
        send({ type: "ENTRY_STATUS_LOADED", status });
        await scheduleAdmission();
      } catch {
        if (active(s) && !abort.signal.aborted) send({ type: "ENTRY_STATUS_FAILED" });
      } finally {
        if (statusAbort === abort) statusAbort = null;
        // Serial polling catches up after sleep or disconnection; no enrollment WebSocket.
        if (!abort.signal.aborted) scheduleStatusPoll(s);
      }
      return;
    }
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

  function scheduleAvailabilityPoll(epoch: number) {
    if (!disposed && epoch === generation && ["confirmExam", "noExam"].includes(getState().step)
      && !getState().context.enrollment && poll === null) {
      poll = setTimeout(() => { poll = null; void loadEnrollments(); }, 5000);
    }
  }

  async function loadEnrollments(): Promise<void> {
    const epoch = generation;
    const checkingChoices = () => !disposed && generation === epoch
      && ["loading", "confirmExam", "noExam"].includes(getState().step) && !getState().context.enrollment;
    try {
      const enrollments = await ports.api.listTodaySchedules();
      if (!checkingChoices()) return;
      if (enrollments.every(exam => exam.enrollmentId === null)) {
        const statuses: NonNullable<MachineState["context"]["availabilityStatuses"]> = {};
        let failed = false;
        const abort = new AbortController(); statusAbort = abort;
        const checked = await Promise.all(enrollments.map(async exam => {
          try {
            if (!ports.api.getScheduleStatus) throw new Error("Entry unavailable");
            const status = await ports.api.getScheduleStatus(exam.scheduleId!, undefined, abort.signal);
            if (status.examScheduleId !== exam.scheduleId) throw new Error("Schedule identity mismatch");
            statuses[exam.scheduleId!] = status;
            return isEligibleChoice(status) ? exam : null;
          } catch { failed = true; return null; }
        }));
        if (statusAbort === abort) statusAbort = null;
        if (!checkingChoices() || abort.signal.aborted) return;
        send({ type: "AVAILABILITY_LOADED", enrollments: checked.filter(exam => exam !== null), statuses, failed });
        scheduleAvailabilityPoll(epoch);
        return;
      }
      if (getState().step === "confirmExam") send({ type: "SCHEDULES_REQUESTED" });
      send({ type: "ENROLLMENTS_LOADED", enrollments, now: ports.clock.now() });
    } catch {
      if (checkingChoices()) {
        send({ type: "AVAILABILITY_LOADED", enrollments: [], statuses: {}, failed: true });
        scheduleAvailabilityPoll(epoch);
      }
      return;
    }
    if (getState().step === "loading" && getState().context.enrollment) await loadStatus();
  }

  return {
    async signedIn() { invalidate(); disposed = false; send({ type: "SIGNED_IN" }); await loadEnrollments(); },
    async refreshSchedules() {
      if (!["confirmExam", "noExam"].includes(getState().step) && !(getState().step === "loading" && !getState().context.enrollment)) return;
      invalidate();
      if (getState().step !== "confirmExam" || !getState().context.availabilityStatuses) send({ type: "SCHEDULES_REQUESTED" });
      await loadEnrollments();
    },
    async retryLoad() {
      if (getState().context.error === "availability") {
        invalidate();
        if (getState().step !== "confirmExam") send({ type: "SCHEDULES_REQUESTED" });
        await loadEnrollments(); return;
      }
      if (getState().step !== "loading" || getState().context.error !== "load") return;
      send({ type: "LOAD_RETRIED" });
      if (getState().context.enrollment) await loadStatus(); else await loadEnrollments();
    },
    async confirmExam(id) {
      if (disposed || getState().step !== "confirmExam" || getState().context.confirmingId) return;
      const selected = getState().context.enrollments.find(exam => examChoiceId(exam) === id);
      if (!selected) return;
      invalidate();
      if (selected.enrollmentId === null) {
        const epoch = generation;
        const abort = new AbortController(); statusAbort = abort;
        send({ type: "CONFIRMATION_CHECKING", id });
        const current = () => !disposed && generation === epoch && !abort.signal.aborted
          && getState().step === "confirmExam" && getState().context.confirmingId === id;
        let status: EntryStatus | undefined;
        try {
          if (!ports.api.getScheduleStatus) throw new Error("Entry unavailable");
          status = await ports.api.getScheduleStatus(id, undefined, abort.signal);
          if (status.examScheduleId !== id) throw new Error("Schedule identity mismatch");
        } catch { status = undefined; }
        if (statusAbort === abort) statusAbort = null;
        if (!current()) return;
        const context = getState().context;
        const statuses = { ...context.availabilityStatuses };
        if (status) statuses[id] = status; else delete statuses[id];
        if (!status || !isEligibleChoice(status)) {
          send({ type: "AVAILABILITY_LOADED", enrollments: context.enrollments.filter(exam => examChoiceId(exam) !== id),
            statuses, failed: !status || context.error === "availability" });
          scheduleAvailabilityPoll(epoch);
          return;
        }
        send({ type: "CONFIRMATION_CANCELLED" });
      }
      send(selected.enrollmentId === null ? { type: "SCHEDULE_CONFIRMED", scheduleId: selected.scheduleId } : { type: "EXAM_CONFIRMED", enrollmentId: selected.enrollmentId });
      if (getState().step === "loading") await loadStatus();
    },
    chooseAnother() {
      const before = getState().step;
      send({ type: "CHOOSE_ANOTHER" });
      if (before !== getState().step) {
        invalidate();
        if (getState().step === "confirmExam") void loadEnrollments();
      }
    },
    devicesDone(result) {
      const s = scope();
      if (!s || !active(s) || getState().step !== "devices") return Promise.resolve();
      if (getState().context.enrollment?.scheduleId) {
        send({ type: "LOCAL_DEVICES_DONE", result });
        return scheduleAdmission();
      }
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
