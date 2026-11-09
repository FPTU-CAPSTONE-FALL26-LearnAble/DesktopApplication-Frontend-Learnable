import type { PlayerNavigation } from "@/shared/ui/patterns/exam/assessment-player-types";
import { emptyAttempt, type AttemptRecord, type AttemptStorage, type SubmissionReceipt } from "../persistence/attemptStorage";

export type AttemptStatus = { status: "unknown" } | { status: "in_progress" } | { status: "submitted"; submittedAt: string };
export type SubmissionPhase = "loading" | "editing" | "saving" | "submitting" | "save-error" | "submit-error" | "reconciling" | "storage-error" | "submitted";
export interface SubmissionState { phase: SubmissionPhase; record: AttemptRecord; error: string | null }
interface Ports {
  storage: AttemptStorage;
  requireCurrentStatus?: boolean;
  saveAll(): Promise<void>;
  getStatus(): Promise<AttemptStatus>;
  submit(intentId: string): Promise<SubmissionReceipt>;
  onChange(state: SubmissionState): void;
  onSubmitted(receipt: SubmissionReceipt): void;
}

/** Persist intent BEFORE POST; after an ambiguous response reconcile before retrying. */
export class SubmissionController {
  private state: SubmissionState = { phase: "loading", record: emptyAttempt(), error: null };
  private disposed = false;
  private busy: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private retryDelay = 1000;
  private recovered = false;
  private verified = false;
  private expired = false;
  private submissionRequested = false;
  private acknowledged: SubmissionReceipt | null = null;
  constructor(private readonly ports: Ports) {}
  get snapshot() { return this.state; }
  get canEdit() { return !this.disposed && this.state.phase === "editing" && !this.expired; }
  private publish(phase: SubmissionPhase, error: string | null = null) {
    if (this.disposed) return;
    this.state = { ...this.state, phase, error };
    this.ports.onChange(this.state);
  }
  private write(record: AttemptRecord) {
    this.ports.storage.write(record);
    this.state = { ...this.state, record };
  }
  private async writeSubmission(submission: AttemptRecord["submission"]) {
    const storage = this.ports.storage;
    if (storage.writeSubmission) {
      await storage.writeSubmission(submission);
      this.state = { ...this.state, record: { ...this.state.record, submission } };
    } else this.write({ ...this.state.record, submission });
  }
  private serialize(operation: () => Promise<void>) {
    if (this.disposed) return Promise.resolve();
    if (this.busy) return this.busy;
    const job = operation();
    this.busy = job;
    void job.then(() => { this.busy = null; }, () => { this.busy = null; });
    return job;
  }
  init() {
    return this.serialize(async () => {
      try {
        const record = this.ports.storage.read();
        if (this.ports.storage.readSubmission) {
          record.submission = await this.ports.storage.readSubmission() ?? record.submission;
        }
        this.state = { ...this.state, record };
        this.recovered = true;
      } catch { this.publish("storage-error", "Unable to recover local attempt details. Saved work has been retained. Retry storage recovery."); return; }
      if (this.disposed) return;
      if (this.state.record.submission.status === "submitted") { await this.complete(this.state.record.submission.receipt); return; }
      if (this.state.record.submission.status === "pending") {
        this.expired ||= this.state.record.submission.expired;
        await this.send();
        return;
      }
      if (this.expired && this.ports.requireCurrentStatus) { await this.startIntent(true); return; }
      try {
        const server = await this.ports.getStatus();
        if (this.disposed) return;
        if (this.ports.requireCurrentStatus && server.status === "unknown") throw new Error("Attempt status unavailable");
        this.verified = true;
        if (server.status === "submitted") { await this.complete({ submittedAt: server.submittedAt }); return; }
      } catch {
        if (this.disposed) return;
        if (this.expired && this.ports.requireCurrentStatus) { await this.startIntent(true); return; }
        this.publish("reconciling", "Unable to verify this attempt's status. Retry the status check before continuing.");
        this.scheduleRetry();
        return;
      }
      if (this.disposed) return;
      if (this.expired) await this.startIntent(true);
      else this.publish("editing");
    });
  }
  requestSubmit(expired = false) {
    this.expired ||= expired;
    this.submissionRequested = true;
    // This flag locks synchronous input even before React renders the next snapshot.
    if (expired && !this.recovered) return Promise.resolve();
    if (this.state.record.submission.status === "editing" && !this.verified && !(this.expired && this.ports.requireCurrentStatus)) return this.init();
    return this.serialize(async () => {
      if (!this.recovered) { await this.recover(); return; }
      if (this.state.record.submission.status === "submitted") return;
      if (this.state.record.submission.status === "pending") { await this.send(); return; }
      await this.startIntent(this.expired);
    });
  }
  private async startIntent(expired: boolean) {
    this.publish("saving");
    try {
      await this.writeSubmission({ status: "pending", intentId: crypto.randomUUID(), expired, postStarted: false });
    } catch { this.publish("storage-error", "Unable to record submission intent on this device. Answers are retained. Retry before submitting."); return; }
    await this.send();
  }
  retry() {
    if (!this.recovered) return this.init();
    if (this.state.record.submission.status === "editing" && !this.verified) return this.init();
    if (this.acknowledged) { const receipt = this.acknowledged; return this.serialize(() => this.complete(receipt)); }
    if (this.state.record.submission.status === "editing" && !this.submissionRequested && !this.expired) {
      try { this.write(this.state.record); this.publish("editing"); }
      catch { this.publish("storage-error", "Unable to save attempt details. Retry local storage."); }
      return Promise.resolve();
    }
    return this.requestSubmit(this.expired);
  }
  private async recover() { this.publish("storage-error", "Attempt recovery must finish before submission."); }
  private scheduleRetry() {
    if (this.disposed) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.retry(); }, this.retryDelay);
    this.retryDelay = Math.min(this.retryDelay * 2, 15_000);
  }
  private async send() {
    const pending = this.state.record.submission;
    if (pending.status !== "pending" || this.disposed) return;
    if (pending.postStarted || this.ports.requireCurrentStatus) {
      this.publish("reconciling");
      try {
        const server = await this.ports.getStatus();
        if (this.disposed) return;
        if (server.status === "submitted") { await this.complete({ submittedAt: server.submittedAt }); return; }
        if (server.status === "unknown") {
          this.publish("reconciling", "Submission is unconfirmed. Answers are retained; keep this exam open and retry the status check, or contact your examiner.");
          if (this.ports.requireCurrentStatus) this.scheduleRetry();
          return;
        }
      } catch { this.publish("reconciling", "Unable to confirm submission. Answers are retained; waiting to retry the status check."); this.scheduleRetry(); return; }
    }
    this.publish("saving");
    try { await this.ports.saveAll(); }
    catch { if (!this.disposed) { this.publish("save-error", "Answers have not all reached the server. Submission is pending; retry saving or reconnect."); this.scheduleRetry(); } return; }
    if (this.disposed) return;
    try { await this.writeSubmission({ ...pending, postStarted: true, expired: this.expired || pending.expired }); }
    catch { this.publish("storage-error", "Unable to preserve submission progress on this device. No submission was sent. Retry saving."); return; }
    if (this.disposed) return;
    this.publish("submitting");
    try {
      const receipt = await this.ports.submit(pending.intentId);
      if (!this.disposed) await this.complete(receipt);
    } catch { if (!this.disposed) { this.publish("submit-error", "Submission could not be confirmed. Your attempt remains locked while its status is checked."); this.scheduleRetry(); } }
  }
  private async complete(receipt: SubmissionReceipt) {
    if (this.disposed) return;
    this.acknowledged = receipt;
    if (this.timer) clearTimeout(this.timer);
    try { await this.writeSubmission({ status: "submitted", receipt }); }
    catch {
      // Keep the pending marker and lock. Server acknowledgement remains authoritative.
      this.publish("storage-error", "The server acknowledged submission, but its receipt could not be saved locally. Retry to recover the receipt.");
      return;
    }
    if (this.disposed) return;
    this.publish("submitted");
    this.ports.onSubmitted(receipt);
  }
  updatePosition(navigation: PlayerNavigation) {
    if (this.disposed || !this.recovered || this.state.phase === "loading" || this.state.record.submission.status === "submitted") return;
    try { this.write({ ...this.state.record, navigation }); this.publish(this.state.phase, this.state.error); }
    catch { this.publish("storage-error", "Unable to save your place in the exam. Retry local storage."); }
  }
  toggleFlag(questionId: string) {
    if (!this.canEdit) return;
    const flags = this.state.record.flags.includes(questionId)
      ? this.state.record.flags.filter((id) => id !== questionId) : [...this.state.record.flags, questionId];
    try { this.write({ ...this.state.record, flags }); this.publish("editing"); }
    catch { this.publish("storage-error", "Unable to save the question flag. Retry local storage."); }
  }
  dispose() { this.disposed = true; if (this.timer) clearTimeout(this.timer); }
}
