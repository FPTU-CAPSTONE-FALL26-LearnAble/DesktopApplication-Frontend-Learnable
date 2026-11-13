export interface StoredAnswer {
  key: string;
  candidateId: string;
  /** The attempt's identifier. Rows written before the rename to "attempt" use this field name, so it stays. */
  sessionId: string;
  questionId: string;
  optionId: string;
  updatedAt: string;
  revision: string;
  synced: 0 | 1;
}
export interface AnswerStorage {
  read(): Promise<StoredAnswer[]>;
  put(answer: StoredAnswer): Promise<void>;
  acknowledge(answer: StoredAnswer): Promise<void>;
  recoverLegacy?(questions: readonly LegacyRecoveryQuestion[]): Promise<void>;
  close(): void;
}

export interface LegacyRecoveryQuestion { id: string; optionIds: readonly string[] }
type LegacyAnswer = Omit<StoredAnswer, "candidateId" | "revision"> & {
  candidateId?: undefined;
  legacyOwnerId?: string;
  legacyRecoveredAt?: string;
};
export class LegacyAnswersNeedOwnership extends Error {
  constructor(public readonly count: number) {
    super("An older local attempt needs ownership verification. Its answers have been retained; contact your examiner.");
    this.name = "LegacyAnswersNeedOwnership";
  }
}

export async function openExamDatabase(): Promise<IDBDatabase> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    let blocked = false;
    const request = indexedDB.open("learnable-exam", 3);
    request.onupgradeneeded = () => {
      const store = request.result.objectStoreNames.contains("answers")
        ? request.transaction!.objectStore("answers")
        : request.result.createObjectStore("answers", { keyPath: "key" });
      if (!store.indexNames.contains("bySession")) store.createIndex("bySession", "sessionId");
      if (!store.indexNames.contains("byAttempt")) store.createIndex("byAttempt", ["candidateId", "sessionId"]);
      if (!request.result.objectStoreNames.contains("submissions")) request.result.createObjectStore("submissions");
    };
    request.onsuccess = () => { if (blocked) request.result.close(); else resolve(request.result); };
    request.onerror = () => reject(request.error);
    request.onblocked = () => { blocked = true; reject(new Error("Close other exam windows before retrying local storage.")); };
  });
  db.onversionchange = () => db.close();
  return db;
}

/** Keep legacy rows intact: their candidate ownership needs server verification. */
export async function openAnswerStorage(candidateId: string, attemptId: string): Promise<AnswerStorage> {
  const db = await openExamDatabase();
  function transaction(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction("answers", mode, { durability: "strict" });
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("Local answer transaction failed."));
      operation(tx.objectStore("answers"));
    });
  }
  return {
    async read() {
      let rows: StoredAnswer[] = [];
      let legacyCount = 0;
      await transaction("readonly", (store) => {
        const request = store.index("bySession").getAll(attemptId);
        request.onsuccess = () => {
          const all = request.result as (StoredAnswer | LegacyAnswer)[];
          legacyCount = all.filter((row) => !row.candidateId && !(row as LegacyAnswer).legacyOwnerId).length;
          rows = all.filter((row): row is StoredAnswer => row.candidateId === candidateId);
        };
      });
      if (legacyCount) throw new LegacyAnswersNeedOwnership(legacyCount);
      return rows;
    },
    put: (answer) => transaction("readwrite", (store) => { store.put(answer); }),
    acknowledge: (answer) => transaction("readwrite", (store) => {
      const request = store.get(answer.key);
      request.onsuccess = () => {
        const current = request.result as StoredAnswer | undefined;
        if (current?.revision === answer.revision) store.put({ ...current, synced: 1 });
      };
    }),
    // The caller must establish ownership first. The UI only exposes this for
    // explicitly confirmed development data; production needs backend proof.
    recoverLegacy: (questions) => new Promise<void>((resolve, reject) => {
      const tx = db.transaction("answers", "readwrite");
      let failure: Error | null = null;
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(failure ?? tx.error ?? new Error("Unable to recover earlier answers. Originals have been retained."));
      const store = tx.objectStore("answers");
      const request = store.index("bySession").getAll(attemptId);
      request.onsuccess = () => {
        try {
          const all = request.result as (StoredAnswer | LegacyAnswer)[];
          const legacy = all.filter((row): row is LegacyAnswer => !row.candidateId && !(row as LegacyAnswer).legacyOwnerId);
          const valid = new Map(questions.map((question) => [question.id, new Set(question.optionIds)]));
          for (const row of legacy) {
            if (!valid.get(row.questionId)?.has(row.optionId) || !Number.isFinite(Date.parse(row.updatedAt))) {
              throw new Error("Some earlier answers do not match this exam or have an invalid timestamp. Originals have been retained; ask your examiner for help.");
            }
          }
          const existing = new Set(all.filter((row) => row.candidateId === candidateId).map((row) => row.questionId));
          for (const row of legacy) {
            if (!existing.has(row.questionId)) store.put({
              key: JSON.stringify([candidateId, attemptId, row.questionId]),
              candidateId, sessionId: attemptId, questionId: row.questionId, optionId: row.optionId,
              updatedAt: row.updatedAt, revision: crypto.randomUUID(), synced: 0,
            } satisfies StoredAnswer);
            // Retain the original key, answer, timestamp and sync state as an
            // archive; never let it override a newer candidate-scoped answer.
            store.put({ ...row, legacyOwnerId: candidateId, legacyRecoveredAt: new Date().toISOString() });
          }
        } catch (cause) {
          failure = cause instanceof Error ? cause : new Error("Earlier answer recovery failed.");
          tx.abort();
        }
      };
    }),
    close: () => db.close(),
  };
}
