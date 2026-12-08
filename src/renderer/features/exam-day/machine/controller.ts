import type { Event, MachineState, TestDayController, TestDayPorts } from "./types";
import { examChoiceId } from "@shared/domain/enrollment";
import { playerAttemptSchema } from "@shared/contracts/exam";
import { StartRefused } from "@shared/domain/start-refusal";
import { isBlockedEntry, permitsAdmission, permitsWaiting, type EntryStatus } from "@shared/domain/entry-status";
import { ApiFailure } from "@/api/client";
import { EntryReviewRequired } from "./errors";
import { gestureUpdateNeeded } from "../gestureSetup";

/** The stable code of a refused consent request, when the exam service gave one. */
const codeOf = (error: unknown) => error instanceof ApiFailure ? error.detail.code : undefined;

function isEligibleChoice(status: EntryStatus) {
  return !["Draft", "Closed", "Cancelled"].includes(status.scheduleStatus)
    && (status.state === "NotCheckedIn" || isBlockedEntry(status) || permitsWaiting(status) || permitsAdmission(status));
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
  let activityAbort: AbortController | null = null;
  let recordingAbort: AbortController | null = null;

  const stopPolling = () => {
    statusAbort?.abort(); statusAbort = null;
    if (poll !== null) clearTimeout(poll);
    poll = null;
  };
  const invalidate = () => {
    generation++; stopPolling(); admission = null; scheduled = null;
    activityAbort?.abort(); activityAbort = null;
    recordingAbort?.abort(); recordingAbort = null;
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
    if (getState().step === "ended") {
      // Over (submitted, checked out, cancelled): a saved device check has nothing left to resume.
      const ended = getState().context.enrollment;
      if (ended) ports.resume?.clearDevices(ended.scheduleId);
      invalidate();
    }
    else if (getState().step === "inExam") stopPolling();
    // Reaching the consent screen with a notice not read yet (first time, after a consent refusal, or after a changed
    // version) reads it. Both are read together so the screen shows once, complete.
    else if (getState().step === "consent") {
      if (getState().context.activity.status === "unchecked") void loadActivityPolicy();
      if (getState().step === "consent" && getState().context.recording.status === "unchecked") void loadRecordingPolicy();
    }
  }

  /** Reads the schedule's activity policy. Satisfied policies continue straight on to waiting or admission. */
  async function loadActivityPolicy(): Promise<void> {
    const s = scope();
    if (!s || !active(s) || getState().step !== "consent") return;
    const status = getState().context.activity.status;
    if (status !== "unchecked" && status !== "failed") return;
    const read = ports.api.getActivityPolicy;
    dispatch({ type: "ACTIVITY_POLICY_REQUESTED" });
    if (!read) {
      // No activity logging on this exam service: nothing to accept.
      send({ type: "ACTIVITY_POLICY_LOADED", policy: { enabled: false, policyVersion: "", retentionDays: 0, consentAccepted: false,
        uploadGraceSeconds: 0, maxBatchSize: 0, maxMetadataBytes: 0, flushIntervalSeconds: 0, flushJitterSeconds: 0, eventTypes: [] } });
      await scheduleAdmission();
      return;
    }
    activityAbort?.abort();
    const abort = new AbortController(); activityAbort = abort;
    try {
      const policy = await read(s.id, abort.signal);
      if (!active(s) || abort.signal.aborted) return;
      send({ type: "ACTIVITY_POLICY_LOADED", policy });
      await scheduleAdmission();
    } catch (error) {
      if (active(s) && !abort.signal.aborted) send({ type: "ACTIVITY_POLICY_FAILED", code: codeOf(error) });
    } finally {
      if (activityAbort === abort) activityAbort = null;
    }
  }

  async function acceptActivity(): Promise<void> {
    const s = scope();
    const activity = getState().context.activity;
    if (!s || !active(s) || getState().step !== "consent" || activity.status !== "required") return;
    const accept = ports.api.acceptActivityConsent;
    if (!accept) return;
    send({ type: "ACTIVITY_CONSENT_REQUESTED" });
    activityAbort?.abort();
    const abort = new AbortController(); activityAbort = abort;
    try {
      await accept(s.id, activity.policy.policyVersion, abort.signal);
      if (!active(s) || abort.signal.aborted) return;
      send({ type: "ACTIVITY_CONSENT_ACCEPTED" });
      await scheduleAdmission();
    } catch (error) {
      if (active(s) && !abort.signal.aborted) send({ type: "ACTIVITY_CONSENT_FAILED", code: codeOf(error) });
    } finally {
      if (activityAbort === abort) activityAbort = null;
    }
  }

  /** Reads the schedule's recording policy. Not required or already accepted continues straight on. */
  async function loadRecordingPolicy(): Promise<void> {
    const s = scope();
    if (!s || !active(s) || getState().step !== "consent") return;
    const status = getState().context.recording.status;
    if (status !== "unchecked" && status !== "failed") return;
    const read = ports.api.getRecordingPolicy;
    dispatch({ type: "RECORDING_POLICY_REQUESTED" });
    if (!read) {
      // No proctoring on this exam service: nothing to accept.
      send({ type: "RECORDING_POLICY_LOADED", policy: { enabled: false, recordingRequired: false, cameraUnavailablePolicy: "Allow",
        policyVersion: "", retentionDays: 0, consentAccepted: false, uploadGraceSeconds: 0, segmentDurationSeconds: 0,
        uploadJitterMaxSeconds: 0, maxSegmentSizeBytes: 0 } });
      await scheduleAdmission();
      return;
    }
    recordingAbort?.abort();
    const abort = new AbortController(); recordingAbort = abort;
    try {
      const policy = await read(s.id, abort.signal);
      if (!active(s) || abort.signal.aborted) return;
      send({ type: "RECORDING_POLICY_LOADED", policy });
      await scheduleAdmission();
    } catch (error) {
      if (active(s) && !abort.signal.aborted) send({ type: "RECORDING_POLICY_FAILED", code: codeOf(error) });
    } finally {
      if (recordingAbort === abort) recordingAbort = null;
    }
  }

  async function acceptRecording(): Promise<void> {
    const s = scope();
    const recording = getState().context.recording;
    if (!s || !active(s) || getState().step !== "consent" || recording.status !== "required") return;
    const accept = ports.api.acceptRecordingConsent;
    if (!accept) return;
    send({ type: "RECORDING_CONSENT_REQUESTED" });
    recordingAbort?.abort();
    const abort = new AbortController(); recordingAbort = abort;
    try {
      await accept(s.id, recording.policy.policyVersion, abort.signal);
      if (!active(s) || abort.signal.aborted) return;
      send({ type: "RECORDING_CONSENT_ACCEPTED" });
      await scheduleAdmission();
    } catch (error) {
      // A changed or switched-off policy is read again by send() (the step returns to `unchecked`).
      if (active(s) && !abort.signal.aborted) send({ type: "RECORDING_CONSENT_FAILED", code: codeOf(error) });
    } finally {
      if (recordingAbort === abort) recordingAbort = null;
    }
  }

  /** One agreement for the whole screen, only while every notice left is waiting for it (none loading or failed). */
  async function acceptAll(): Promise<void> {
    const { step, context } = getState();
    if (step !== "consent") return;
    const pending = [context.activity, context.recording].filter(consent => consent.status !== "satisfied");
    if (!pending.length || pending.some(consent => consent.status !== "required")) return;
    if (context.activity.status === "required") {
      await acceptActivity();
      if (getState().step !== "consent" || getState().context.activity.status !== "satisfied") return;
    }
    if (getState().context.recording.status === "required") await acceptRecording();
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
          send(error instanceof StartRefused ? { type: "START_REFUSED", refusal: error.refusal }
            : error instanceof EntryReviewRequired ? { type: "START_NEEDS_REVIEW" } : { type: "START_FAILED" });
      }
    })();
    admission = { scope: s, promise: pending };
    void pending.then(() => {
      if (admission?.promise === pending) admission = null;
      scheduleStatusPoll(s);
    });
    return pending;
  }

  /** Chooses the schedule, with the device check this computer kept for it if its attempt is resumed. */
  function confirm(scheduleId: string) {
    send({ type: "SCHEDULE_CONFIRMED", scheduleId, resumeDevices: ports.resume?.savedDevices(scheduleId) ?? null });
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
      const available = checked.filter(exam => exam !== null);
      send({ type: "AVAILABILITY_LOADED", enrollments: available, statuses, failed });
      // An attempt already started (crash, lost connection) is resumed without asking the student to choose it again.
      const started = available.find(exam => statuses[exam.scheduleId]?.state === "InProgress" && permitsAdmission(statuses[exam.scheduleId]));
      if (started && getState().step === "confirmExam") {
        confirm(started.scheduleId);
        if (getState().step === "loading") await loadStatus();
        return;
      }
      scheduleAvailabilityPoll(epoch);
    } catch {
      if (checkingChoices()) {
        send({ type: "AVAILABILITY_LOADED", enrollments: [], statuses: {}, failed: true });
        scheduleAvailabilityPoll(epoch);
      }
    }
  }

  return {
    async signedIn() {
      invalidate(); disposed = false; send({ type: "SIGNED_IN" });
      // First of all, this computer's gesture settings must match the university's latest version.
      if (ports.gestures) {
        const epoch = generation;
        const latest = await ports.gestures.latest();
        if (disposed || epoch !== generation || getState().step !== "loading") return;
        if (gestureUpdateNeeded(latest, ports.gestures.installed())) {
          send({ type: "GESTURE_UPDATE_REQUIRED", configuration: latest! });
          return;
        }
      }
      await loadEnrollments();
    },
    async updateGestureSettings() {
      const configuration = getState().context.gestureUpdate;
      if (disposed || getState().step !== "gestureUpdate" || !configuration) return;
      ports.gestures?.install(configuration);
      send({ type: "GESTURE_UPDATE_INSTALLED" });
      await loadEnrollments();
    },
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
      confirm(selected.scheduleId);
      if (getState().step === "loading") await loadStatus();
    },
    chooseAnother(devStepBack = false) {
      const before = getState().step;
      send({ type: devStepBack ? "DEV_STEP_BACK" : "CHOOSE_ANOTHER" });
      if (before !== getState().step) {
        invalidate(); const s = scope();
        if (getState().step === "confirmExam") void loadEnrollments(); else if (s) scheduleStatusPoll(s);
      }
    },
    devicesDone(result) {
      const s = scope();
      if (!s || !active(s) || getState().step !== "devices") return Promise.resolve();
      send({ type: "LOCAL_DEVICES_DONE", result });
      if (getState().context.deviceResult === result) ports.resume?.saveDevices(s.id, result);
      return scheduleAdmission();
    },
    retryConsent: async () => { await Promise.all([loadActivityPolicy(), loadRecordingPolicy()]); },
    acceptConsent: () => acceptAll(),
    retryStart: preflightId => admit(true, preflightId),
    signOut() { invalidate(); send({ type: "SIGNED_OUT" }); },
    dispose() { disposed = true; invalidate(); },
  };
}
