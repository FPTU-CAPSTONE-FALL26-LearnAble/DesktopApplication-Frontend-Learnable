import type { DeviceResult, Event, MachineState, TestDayPorts } from "./types";
import { examChoiceId } from "@shared/domain/enrollment";
import { playerAttemptSchema } from "@shared/contracts/exam";
import { StartRefused } from "@shared/domain/start-refusal";
import { isBlockedEntry, permitsAdmission, permitsWaiting, type EntryStatus } from "@shared/domain/entry-status";

function isEligibleChoice(status: EntryStatus) {
  return !["Draft", "Closed", "Cancelled"].includes(status.scheduleStatus)
    && (status.state === "NotCheckedIn" || isBlockedEntry(status) || permitsWaiting(status) || permitsAdmission(status));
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
  let generation = 0;
  let disposed = false;
  type Scope = { generation: number; id: string };
  let admission: { scope: Scope; promise: Promise<void> } | null = null;
  let scheduled: Promise<void> | null = null;
  let statusAbort: AbortController | null = null;
  let poll: ReturnType<typeof setTimeout> | null = null;

  const stopPolling = () => {
    statusAbort?.abort(); statusAbort = null;
    if (poll !== null) clearTimeout(poll);
    poll = null;
  };
  const invalidate = () => {
    generation++; stopPolling(); admission = null; scheduled = null;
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
    const entry = context.entryStatus;
    return Boolean(context.enrollment && context.deviceResult?.audioOk && entry && permitsAdmission(entry));
  };

  function scheduleStatusPoll(s: Scope) {
    if (active(s) && getState().context.error !== "load" && poll === null && !statusAbort) {
      poll = setTimeout(() => { poll = null; void loadStatus(); }, 5000);
    }
  }

  function send(event: Event) {
    dispatch(event);
    if (getState().step === "ended") invalidate();
    else if (getState().step === "inExam") stopPolling();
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

  function admit(recoverFirst: boolean, preflightId?: string): Promise<void> {
    const s = scope();
    if (!s || !active(s)) return Promise.resolve();
    if (admission?.scope.generation === s.generation && admission.scope.id === s.id) return admission.promise;
    if (recoverFirst ? getState().step !== "startError" : getState().step !== "ready" || !eligible()) return Promise.resolve();
    send({ type: "START_REQUESTED" });
    const pending = (async () => {
      try {
        if (recoverFirst) {
          if (!ports.api.getScheduleStatus) throw new Error("Entry unavailable");
          stopPolling();
          const abort = new AbortController(); statusAbort = abort;
          let status;
          try { status = await ports.api.getScheduleStatus(s.id, undefined, abort.signal); }
          finally { if (statusAbort === abort) statusAbort = null; }
          if (!active(s) || abort.signal.aborted) return;
          send({ type: "ENTRY_STATUS_LOADED", status });
          if (getState().step !== "starting" || !eligible()) return;
        }
        // Main alone admits the student to the attempt. Without it there is no way in.
        if (!ports.protectedAdmission) throw new Error("Signed admission required");
        const attempt = playerAttemptSchema.parse(await ports.protectedAdmission(s.id, preflightId));
        if (active(s) && getState().step === "starting") send({ type: "START_OK", attempt });
      } catch (error) {
        if (active(s) && getState().step === "starting")
          send(error instanceof StartRefused ? { type: "START_REFUSED", refusal: error.refusal } : { type: "START_FAILED" });
      }
    })();
    admission = { scope: s, promise: pending };
    void pending.then(() => {
      if (admission?.promise === pending) admission = null;
      scheduleStatusPoll(s);
    });
    return pending;
  }

  async function loadStatus(): Promise<void> {
    const s = scope();
    if (!s) return;
    if (!ports.api.getScheduleStatus) {
      send({ type: "ENTRY_UNAVAILABLE" });
      return;
    }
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
      // Serial polling catches up after sleep or disconnection.
      if (!abort.signal.aborted) scheduleStatusPoll(s);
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
      const statuses: NonNullable<MachineState["context"]["availabilityStatuses"]> = {};
      let failed = false;
      const abort = new AbortController(); statusAbort = abort;
      const checked = await Promise.all(enrollments.map(async exam => {
        try {
          if (!ports.api.getScheduleStatus) throw new Error("Entry unavailable");
          const status = await ports.api.getScheduleStatus(exam.scheduleId, undefined, abort.signal);
          if (status.examScheduleId !== exam.scheduleId) throw new Error("Schedule identity mismatch");
          statuses[exam.scheduleId] = status;
          return isEligibleChoice(status) ? exam : null;
        } catch { failed = true; return null; }
      }));
      if (statusAbort === abort) statusAbort = null;
      if (!checkingChoices() || abort.signal.aborted) return;
      send({ type: "AVAILABILITY_LOADED", enrollments: checked.filter(exam => exam !== null), statuses, failed });
      scheduleAvailabilityPoll(epoch);
    } catch {
      if (checkingChoices()) {
        send({ type: "AVAILABILITY_LOADED", enrollments: [], statuses: {}, failed: true });
        scheduleAvailabilityPoll(epoch);
      }
    }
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
      send({ type: "SCHEDULE_CONFIRMED", scheduleId: selected.scheduleId });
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
      send({ type: "LOCAL_DEVICES_DONE", result });
      return scheduleAdmission();
    },
    retryStart: preflightId => admit(true, preflightId),
    signOut() { invalidate(); send({ type: "SIGNED_OUT" }); },
    dispose() { disposed = true; invalidate(); },
  };
}
