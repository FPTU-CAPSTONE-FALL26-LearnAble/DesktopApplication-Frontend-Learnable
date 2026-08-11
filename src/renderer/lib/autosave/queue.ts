import { announce } from "@/shared/a11y/announcer";
import { vi } from "@/shared/strings/vi";

/**
 * Auto-save FR-06 / RULE-03 / NFR-08, NFR-09 theo thiết kế §11 mục 2:
 * mỗi thay đổi đáp án ghi ĐỒNG BỘ vào IndexedDB trước, rồi hàng đợi nền
 * đẩy lên API-06 với retry + backoff. Mất mạng: tiếp tục ghi máy, UI báo rõ.
 * Kết nối lại: hàng đợi tự xả, phiên rehydrate từ trạng thái cục bộ.
 */

export type AutosaveStatus = "saved" | "saving" | "offline" | "error";

interface StoredAnswer {
  key: string; // `${sessionId}:${questionId}`
  sessionId: string;
  questionId: string;
  optionId: string;
  updatedAt: string;
  synced: 0 | 1;
}

const DB_NAME = "learnable-exam";
const STORE = "answers";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "key" });
        store.createIndex("bySession", "sessionId");
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbPut(db: IDBDatabase, value: StoredAnswer): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function idbBySession(db: IDBDatabase, sessionId: string): Promise<StoredAnswer[]> {
  return new Promise((resolve, reject) => {
    const req = db
      .transaction(STORE, "readonly")
      .objectStore(STORE)
      .index("bySession")
      .getAll(sessionId);
    req.onsuccess = () => resolve(req.result as StoredAnswer[]);
    req.onerror = () => reject(req.error);
  });
}

export interface AutosaveQueueOptions {
  sessionId: string;
  /** Gọi API-06 — inject để queue test được và không dính vào api/ cụ thể */
  flush: (answer: { questionId: string; optionId: string; clientTimestamp: string }) => Promise<unknown>;
  onStatus: (status: AutosaveStatus) => void;
}

export class AutosaveQueue {
  private db: IDBDatabase | null = null;
  private flushing = false;
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private status: AutosaveStatus = "saved";
  private wasOffline = false;

  constructor(private readonly opts: AutosaveQueueOptions) {
    window.addEventListener("online", this.handleOnline);
    window.addEventListener("offline", this.handleOffline);
  }

  /** Mở DB và trả về đáp án đã lưu cục bộ để rehydrate phiên (NFR-09). */
  async init(): Promise<Record<string, string>> {
    this.db = await openDb();
    const rows = await idbBySession(this.db, this.opts.sessionId);
    const answers: Record<string, string> = {};
    for (const row of rows) answers[row.questionId] = row.optionId;
    if (rows.some((r) => !r.synced)) void this.drain();
    return answers;
  }

  /**
   * Ghi máy TRƯỚC (fire-and-forget về phía caller — UI không đợi),
   * announce lạc quan ngay tại sự kiện (NFR-12), rồi xếp hàng đẩy server.
   */
  enqueue(questionId: string, optionId: string): void {
    if (!this.db || this.disposed) return;
    const row: StoredAnswer = {
      key: `${this.opts.sessionId}:${questionId}`,
      sessionId: this.opts.sessionId,
      questionId,
      optionId,
      updatedAt: new Date().toISOString(),
      synced: 0,
    };
    void idbPut(this.db, row).then(() => this.drain());
  }

  private setStatus(status: AutosaveStatus): void {
    if (this.status === status || this.disposed) return;
    this.status = status;
    this.opts.onStatus(status);
    // Chuyển trạng thái là sự kiện đáng nghe — mất kết nối phải assertive.
    if (status === "offline") announce(vi.announce.offlineSaving, { assertive: true });
    if (status === "error") announce(vi.announce.saveFailed);
  }

  private handleOnline = (): void => {
    if (this.wasOffline) {
      this.wasOffline = false;
      announce(vi.announce.connectionRestored);
    }
    this.attempt = 0;
    void this.drain();
  };

  private handleOffline = (): void => {
    this.wasOffline = true;
    this.setStatus("offline");
  };

  private async drain(): Promise<void> {
    if (this.flushing || !this.db || this.disposed) return;
    if (!navigator.onLine) {
      this.wasOffline = true;
      this.setStatus("offline");
      return;
    }
    this.flushing = true;
    this.setStatus("saving");

    try {
      let pending = (await idbBySession(this.db, this.opts.sessionId)).filter((r) => !r.synced);
      while (pending.length > 0) {
        for (const row of pending) {
          await this.opts.flush({
            questionId: row.questionId,
            optionId: row.optionId,
            clientTimestamp: row.updatedAt,
          });
          await idbPut(this.db, { ...row, synced: 1 });
        }
        // Trong lúc flush có thể có đáp án mới — lặp tới khi cạn.
        pending = (await idbBySession(this.db, this.opts.sessionId)).filter((r) => !r.synced);
      }
      this.attempt = 0;
      this.setStatus("saved");
      announce(vi.announce.saved);
    } catch {
      // Thất bại: backoff mũ, tối đa 15s — không bao giờ bỏ cuộc trong phiên thi.
      this.attempt += 1;
      this.setStatus(navigator.onLine ? "error" : "offline");
      const delayMs = Math.min(1000 * 2 ** this.attempt, 15_000);
      this.retryTimer = setTimeout(() => void this.drain(), delayMs);
    } finally {
      this.flushing = false;
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    window.removeEventListener("online", this.handleOnline);
    window.removeEventListener("offline", this.handleOffline);
    this.db?.close();
  }
}
