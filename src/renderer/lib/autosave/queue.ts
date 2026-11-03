import { announce } from "@/shared/a11y/announcer";
import { vi } from "@/shared/strings/vi";
import { openAnswerStorage, type AnswerStorage, type StoredAnswer, type LegacyRecoveryQuestion } from "./answerStorage";

export type AutosaveStatus = "saved" | "saving" | "offline" | "error";
export interface AutosaveQueueOptions {
  sessionId: string;
  candidateId: string;
  flush: (answer: { questionId: string; optionId: string; clientTimestamp: string }) => Promise<unknown>;
  onStatus: (status: AutosaveStatus) => void;
  onStorageError?: (error: Error | null) => void;
  openStorage?: () => Promise<AnswerStorage>;
}

/** Serialize local writes; acknowledge only the revision actually sent to the server. */
export class AutosaveQueue {
  private storage: AnswerStorage | null = null;
  private writes: Promise<void> = Promise.resolve();
  private pendingLocal = new Map<string, StoredAnswer>();
  private localError: Error | null = null;
  private inFlight: Promise<void> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;
  private disposed = false;
  private status: AutosaveStatus = "saving";
  private lastProblem: "offline" | "error" | null = null;
  constructor(private readonly opts: AutosaveQueueOptions) {
    window.addEventListener("online", this.handleOnline);
    window.addEventListener("offline", this.handleOffline);
  }
  async init(): Promise<Record<string, string>> {
    try {
      const storage = await (this.opts.openStorage?.() ?? openAnswerStorage(this.opts.candidateId, this.opts.sessionId));
      if (this.disposed) { storage.close(); throw new Error("Attempt closed."); }
      this.storage = storage;
      const rows = await storage.read();
      if (this.disposed) throw new Error("Attempt closed.");
      if (rows.some((row) => !row.synced)) this.backgroundDrain();
      else this.setStatus("saved");
      return Object.fromEntries(rows.map((row) => [row.questionId, row.optionId]));
    } catch (cause) { this.storageFailed(cause); throw cause; }
  }
  enqueue(questionId: string, optionId: string): Promise<void> {
    if (!this.storage || this.disposed) return Promise.reject(new Error("Local answer storage is not ready."));
    const row: StoredAnswer = {
      key: JSON.stringify([this.opts.candidateId, this.opts.sessionId, questionId]),
      candidateId: this.opts.candidateId, sessionId: this.opts.sessionId,
      questionId, optionId, updatedAt: new Date().toISOString(), revision: crypto.randomUUID(), synced: 0,
    };
    this.pendingLocal.set(questionId, row);
    this.setStatus("saving");
    const write = this.writes.then(() => this.persist(row));
    this.writes = write.catch(() => {});
    void write.then(() => this.backgroundDrain(), () => {});
    return write;
  }
  async recoverLegacy(questions: readonly LegacyRecoveryQuestion[]): Promise<void> {
    if (this.disposed || !this.storage?.recoverLegacy) throw new Error("Earlier answer recovery is unavailable.");
    await this.storage.recoverLegacy(questions);
  }
  private async persist(row: StoredAnswer) {
    try {
      if (this.disposed || !this.storage) throw new Error("Attempt closed.");
      await this.storage.put(row);
      if (this.pendingLocal.get(row.questionId)?.revision === row.revision) this.pendingLocal.delete(row.questionId);
      if (!this.pendingLocal.size) { this.localError = null; if (!this.disposed) this.opts.onStorageError?.(null); }
    } catch (cause) { this.storageFailed(cause); throw cause; }
  }
  /** Wait for local commits as well as all acknowledged network revisions. */
  async waitForSaved(): Promise<void> {
    await this.writes;
    if (this.localError) throw this.localError;
    await this.drain();
  }
  async retry(): Promise<void> {
    await this.writes;
    const retry = this.writes.then(async () => {
      for (const row of [...this.pendingLocal.values()]) await this.persist(row);
      try {
        if (this.disposed || !this.storage) throw new Error("Local answer storage is unavailable.");
        await this.storage.read();
        this.localError = null;
        if (!this.disposed) this.opts.onStorageError?.(null);
      } catch (cause) { this.storageFailed(cause); throw cause; }
    });
    this.writes = retry.catch(() => {});
    await retry;
    await this.waitForSaved();
  }
  private storageFailed(cause: unknown) {
    this.localError = cause instanceof Error ? cause : new Error("Unable to save answers on this device.");
    if (!this.disposed) this.opts.onStorageError?.(this.localError);
    this.setStatus("error");
  }
  private setStatus(status: AutosaveStatus) {
    if (this.disposed || this.status === status) return;
    this.status = status;
    this.opts.onStatus(status);
    if (status === "offline" || status === "error") {
      if (this.lastProblem !== status) {
        // Local storage failures already render an urgent recovery alert.
        if (!(status === "error" && this.localError && this.opts.onStorageError)) {
          announce(status === "offline" ? vi.announce.offlineSaving : vi.announce.saveFailed, { assertive: true });
        }
        this.lastProblem = status;
      }
    } else if (status === "saved") this.lastProblem = null;
  }
  private backgroundDrain() { void this.drain().catch(() => {}); }
  private handleOnline = () => {
    if (this.lastProblem === "offline") {
      announce(vi.announce.connectionRestored);
      this.lastProblem = null;
    }
    this.attempt = 0; void this.retry().catch(() => {});
  };
  private handleOffline = () => { this.setStatus("offline"); };
  private drain(): Promise<void> {
    if (this.inFlight) return this.inFlight;
    const run = this.performDrain().catch((cause) => {
      if (!this.disposed) {
        this.setStatus(this.localError || navigator.onLine ? "error" : "offline");
        if (!this.localError) {
          if (this.retryTimer) clearTimeout(this.retryTimer);
          this.retryTimer = setTimeout(() => this.backgroundDrain(), Math.min(1000 * 2 ** this.attempt++, 15_000));
        }
      }
      throw cause;
    });
    this.inFlight = run;
    void run.then(() => { this.inFlight = null; }, () => { this.inFlight = null; });
    return run;
  }
  private async performDrain() {
    this.setStatus("saving");
    for (;;) {
      await this.writes;
      if (this.disposed || !this.storage) throw new Error("Local answer storage is unavailable.");
      if (this.localError) throw this.localError;
      if (!navigator.onLine) { this.setStatus("offline"); throw new Error("Answers are waiting for a connection."); }
      let rows: StoredAnswer[];
      try { rows = await this.storage.read(); } catch (cause) { this.storageFailed(cause); throw cause; }
      const pending = rows.filter((row) => !row.synced);
      if (!pending.length) {
        if (this.pendingLocal.size) continue;
        this.attempt = 0;
        if (this.retryTimer) clearTimeout(this.retryTimer);
        this.setStatus("saved");
        return;
      }
      for (const row of pending) {
        if (this.disposed) throw new Error("Attempt closed.");
        await this.opts.flush({ questionId: row.questionId, optionId: row.optionId, clientTimestamp: row.updatedAt });
        if (this.disposed) throw new Error("Attempt closed.");
        try { await this.storage.acknowledge(row); } catch (cause) { this.storageFailed(cause); throw cause; }
      }
    }
  }
  dispose() {
    this.disposed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    window.removeEventListener("online", this.handleOnline);
    window.removeEventListener("offline", this.handleOffline);
    this.storage?.close();
  }
}
