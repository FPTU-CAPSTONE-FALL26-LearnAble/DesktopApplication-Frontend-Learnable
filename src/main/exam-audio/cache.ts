import type { AttemptSnapshot } from "@shared/domain/attempt";

/** One downloaded clip, held in memory only. */
export interface AudioClip { type: string; bytes: Uint8Array }
interface Link { url: string; expiresAt: number }

export interface ExamAudioPorts {
  /** Main's own authenticated read of the attempt; each read signs fresh links. */
  read(attemptId: string, signal: AbortSignal): Promise<AttemptSnapshot>;
  /** Fetches one signed storage link. Never sends the sign-in. */
  download(url: string, signal: AbortSignal): Promise<Response>;
  now(): number;
  maxClipBytes?: number;
  maxTotalBytes?: number;
  concurrency?: number;
  /**
   * Development only: hosts (`host` or `host:port`) whose clips may come over plain HTTP, such as the local mock
   * backend. Always empty in a packaged build, where every clip must be HTTPS.
   */
  httpHosts?: readonly string[];
  /** Development diagnostics. */
  log?: (...parts: unknown[]) => void;
}

/** A link this close to expiry is refreshed before use. */
const EXPIRY_MARGIN_MS = 15_000;
const TYPES: Record<string, string> = { wav: "audio/wav", mp3: "audio/mpeg", ogg: "audio/ogg", m4a: "audio/mp4", webm: "audio/webm" };

export const SCENARIO_CLIP_KEY = "scenario";

export const clipKey = (questionId: string, optionId?: string) =>
  (optionId ? `${questionId}/${optionId}` : questionId).toLowerCase();

/** Every clip an attempt names, by key. */
export function attemptLinks(snapshot: AttemptSnapshot): Map<string, Link> {
  const links = new Map<string, Link>();
  const add = (key: string, audio: { url: string; expiresAt: string } | null) => {
    if (audio) links.set(key, { url: audio.url, expiresAt: Date.parse(audio.expiresAt) });
  };
  if (snapshot.scenario?.audio) add(SCENARIO_CLIP_KEY, snapshot.scenario.audio);
  for (const question of [...snapshot.questions].sort((a, b) => a.position - b.position)) {
    add(clipKey(question.attemptQuestionId), question.audio);
    for (const option of question.options) add(clipKey(question.attemptQuestionId, option.optionId), option.audio);
  }
  return links;
}

function contentType(response: Response, url: string): string {
  const declared = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (declared?.startsWith("audio/")) return declared;
  const extension = /\.([a-z0-9]+)$/i.exec(new URL(url).pathname)?.[1]?.toLowerCase();
  return (extension && TYPES[extension]) || "application/octet-stream";
}

/**
 * The admitted attempt's question and option audio, downloaded once into memory and kept until the attempt ends. A
 * link that has expired, or a download the storage host refuses, is answered by reading the attempt again for fresh
 * links; the clip is then tried once more. Nothing is written to disk.
 */
export function createExamAudioCache(ports: ExamAudioPorts) {
  const maxClip = ports.maxClipBytes ?? 32 * 1024 * 1024;
  const maxTotal = ports.maxTotalBytes ?? 512 * 1024 * 1024;
  const concurrency = ports.concurrency ?? 4;
  const httpHosts = ports.httpHosts ?? [];
  const allowedLink = (value: string) => {
    const url = new URL(value);
    if (url.protocol === "https:") return true;
    return url.protocol === "http:" && (httpHosts.includes(url.hostname) || httpHosts.includes(`${url.hostname}:${url.port || "80"}`));
  };
  let current: {
    attemptId: string; controller: AbortController; links: Map<string, Link>; clips: Map<string, Promise<AudioClip | null>>;
    refreshing: Promise<boolean> | null; total: number; ready: Promise<void>;
  } | null = null;

  async function fetchClip(session: NonNullable<typeof current>, key: string): Promise<AudioClip | null> {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (session.controller.signal.aborted) return null;
      let link = session.links.get(key);
      if (!link) { ports.log?.("no link for", key); return null; }
      if (link.expiresAt - ports.now() < EXPIRY_MARGIN_MS) {
        if (!await refresh(session)) return null;
        link = session.links.get(key);
        if (!link) return null;
      }
      try {
        if (!allowedLink(link.url)) { ports.log?.("link not allowed", link.url); return null; }
        const response = await ports.download(link.url, session.controller.signal);
        ports.log?.("download", key, response.status);
        if (!response.ok) {
          await response.body?.cancel().catch(() => {});
          // A refused or expired signature: read fresh links once, then try again.
          if (attempt === 0 && response.status >= 400 && response.status < 500 && await refresh(session)) continue;
          return null;
        }
        const declared = Number(response.headers.get("content-length"));
        if (declared > maxClip || session.total + (declared || 0) > maxTotal) { await response.body?.cancel().catch(() => {}); return null; }
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (!bytes.byteLength || bytes.byteLength > maxClip || session.total + bytes.byteLength > maxTotal) return null;
        if (session.controller.signal.aborted) return null;
        session.total += bytes.byteLength;
        return { type: contentType(response, link.url), bytes };
      } catch (error) {
        ports.log?.("download failed", key, error);
        if (session.controller.signal.aborted) return null;
        if (attempt === 0 && await refresh(session)) continue;
        return null;
      }
    }
    return null;
  }

  /** One read at a time; every waiter shares its outcome. */
  function refresh(session: NonNullable<typeof current>): Promise<boolean> {
    session.refreshing ??= ports.read(session.attemptId, session.controller.signal).then(snapshot => {
      if (snapshot.attemptId.toLowerCase() !== session.attemptId) return false;
      session.links = attemptLinks(snapshot);
      return true;
    }, (error) => { ports.log?.("read failed", error); return false; }).finally(() => { session.refreshing = null; });
    return session.refreshing;
  }

  function load(session: NonNullable<typeof current>, key: string): Promise<AudioClip | null> {
    let clip = session.clips.get(key);
    if (!clip) {
      clip = fetchClip(session, key);
      session.clips.set(key, clip);
    }
    return clip;
  }

  return {
    /** Starts downloading the attempt's clips. Calling it again for the same attempt changes nothing. */
    prepare(attemptId: string): Promise<void> {
      const id = attemptId.toLowerCase();
      if (current?.attemptId === id) return current.ready;
      ports.log?.("prepare", id);
      this.clear();
      const session: NonNullable<typeof current> = {
        attemptId: id, controller: new AbortController(), links: new Map(), clips: new Map(), refreshing: null, total: 0,
        ready: Promise.resolve(),
      };
      current = session;
      session.ready = (async () => {
        if (!await refresh(session)) return;
        // Questions first, in order, so the clip a student hears first arrives first.
        const keys = [...session.links.keys()];
        let next = 0;
        await Promise.all(Array.from({ length: Math.min(concurrency, keys.length) }, async () => {
          while (next < keys.length && !session.controller.signal.aborted) await load(session, keys[next++]);
        }));
      })();
      return session.ready;
    },
    /** A clip of the prepared attempt. A clip that failed earlier is tried again with fresh links. */
    async get(attemptId: string, questionId: string, optionId?: string): Promise<AudioClip | null> {
      return this.getByKey(attemptId, clipKey(questionId, optionId));
    },
    /** The shared scenario clip of the prepared attempt, if present. */
    async getScenario(attemptId: string): Promise<AudioClip | null> {
      return this.getByKey(attemptId, SCENARIO_CLIP_KEY);
    },
    async getByKey(attemptId: string, key: string): Promise<AudioClip | null> {
      const session = current;
      if (!session || session.attemptId !== attemptId.toLowerCase()) { ports.log?.("get: not the prepared attempt", attemptId, session?.attemptId); return null; }
      const clip = await load(session, key);
      if (clip || session !== current || session.controller.signal.aborted) return clip;
      // Not one this attempt names, even after a fresh read: nothing to play.
      if (!session.links.has(key) && !await refresh(session)) return null;
      if (!session.links.has(key)) return null;
      session.clips.delete(key);
      return load(session, key);
    },
    attemptId: () => current?.attemptId ?? null,
    /** Drops every clip and stops every download. */
    clear(): void {
      current?.controller.abort();
      current = null;
    },
  };
}
export type ExamAudioCache = ReturnType<typeof createExamAudioCache>;
