import type { ExamAudioApi } from "@shared/contracts/exam-audio";
import type { AttemptAudio } from "@shared/domain/attempt";

export type ClipRequest =
  | { attemptId: string; questionId: string; optionId?: string; link: AttemptAudio | null }
  | { attemptId: string; scenario: true; link: AttemptAudio | null };

/**
 * Object URLs for an attempt's clips. Inside the desktop app main holds every clip of the admitted attempt and hands
 * over its bytes. Without that bridge (a browser preview, an attempt main did not admit) the snapshot's own link is
 * fetched while it is still valid. Each clip is loaded once; `dispose` frees them all.
 */
export function createClipLoader(api: ExamAudioApi | undefined = window.learnable?.examAudio, doFetch: typeof fetch = (...args) => fetch(...args)) {
  const urls = new Map<string, Promise<string | null>>();
  let disposed = false;

  async function bytesFromMain(request: ClipRequest): Promise<Blob | null> {
    if (!api) return null;
    const result = "scenario" in request
      ? await api.get({ attemptId: request.attemptId, scenario: true })
      : await api.get({ attemptId: request.attemptId, questionId: request.questionId, ...(request.optionId ? { optionId: request.optionId } : {}) });
    return result.ok ? new Blob([result.bytes], { type: result.type }) : null;
  }
  async function bytesFromLink(request: ClipRequest): Promise<Blob | null> {
    if (!request.link || Date.parse(request.link.expiresAt) <= Date.now()) return null;
    const response = await doFetch(request.link.url, { credentials: "omit", cache: "no-store" });
    return response.ok ? response.blob() : null;
  }

  return {
    load(request: ClipRequest): Promise<string | null> {
      const key = "scenario" in request ? "scenario" : `${request.questionId}/${request.optionId ?? ""}`;
      let url = urls.get(key);
      if (!url) {
        url = (async () => {
          try {
            const blob = (await bytesFromMain(request)) ?? (await bytesFromLink(request));
            if (!blob || disposed) return null;
            return URL.createObjectURL(blob);
          } catch { return null; }
        })();
        // A failure is not remembered, so asking again tries again.
        void url.then(value => { if (!value) urls.delete(key); });
        urls.set(key, url);
      }
      return url;
    },
    dispose() {
      disposed = true;
      for (const url of urls.values()) void url.then(value => { if (value) URL.revokeObjectURL(value); });
      urls.clear();
    },
  };
}
export type ClipLoader = ReturnType<typeof createClipLoader>;

/** Whether a screen reader is using the app. Outside the desktop app it cannot be known, so it is taken as not. */
export async function screenReaderActive(api: ExamAudioApi | undefined = window.learnable?.examAudio): Promise<boolean> {
  try { return Boolean(await api?.screenReaderActive()); } catch { return false; }
}
