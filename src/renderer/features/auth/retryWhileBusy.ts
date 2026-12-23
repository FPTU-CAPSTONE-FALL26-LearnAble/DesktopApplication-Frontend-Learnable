import { ApiFailure } from "@/api/client";
import { FACE_RATE_LIMITED } from "@shared/contracts/auth";

/** How long one request keeps being offered to a busy server before the student is told. */
export const BUSY_BUDGET_MS = 30_000;
const FIRST_DELAY_MS = 800;
const MAX_DELAY_MS = 3_000;

const isBusy = (error: unknown): boolean =>
  error instanceof ApiFailure && error.detail.code === FACE_RATE_LIMITED;

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", done, { once: true });
  });
}

/**
 * Sends a face sign-in request again while the server answers `FACE_RATE_LIMITED`. A whole exam room signs in at
 * once and the server refuses what it cannot handle at that moment; a refused request was not acted on. The delays
 * are random so that refused computers do not all come back together. Any other failure is thrown at once.
 */
export async function retryWhileBusy<T>(
  send: () => Promise<T>,
  options: { signal?: AbortSignal; onBusy?: () => void; budgetMs?: number } = {},
): Promise<T> {
  const { signal, onBusy, budgetMs = BUSY_BUDGET_MS } = options;
  let waited = 0;
  for (let ceiling = FIRST_DELAY_MS; ; ceiling = Math.min(ceiling * 1.5, MAX_DELAY_MS)) {
    try {
      return await send();
    } catch (error) {
      if (!isBusy(error) || signal?.aborted || waited >= budgetMs) throw error;
      onBusy?.();
      const delay = ceiling * (0.5 + Math.random() / 2);
      await pause(delay, signal);
      waited += delay;
      if (signal?.aborted) throw error;
    }
  }
}
