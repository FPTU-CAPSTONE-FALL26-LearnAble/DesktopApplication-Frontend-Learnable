import { describe, expect, it, vi } from "vitest";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { createExamAudioCache } from "./cache";

const ATTEMPT = "e0aa17e1-3481-4956-bdb1-36bfab535e7c";
const Q1 = "80110a50-ff6f-4a53-8d1c-4d422f2f1fda", Q2 = "78df53ac-25fe-4960-87bd-98971efe84c5";
const OPT = "9fc59a4d-dcf6-46e4-b9fe-6e79e63ce4eb";

function snapshot(now: number, version = 1, attemptId = ATTEMPT): AttemptSnapshot {
  const audio = (name: string) => ({ url: `https://bucket.example/${name}.wav?v=${version}`, expiresAt: new Date(now + 600_000).toISOString() });
  return {
    attemptId, questions: [
      { attemptQuestionId: Q2, questionType: "Single", position: 2, content: "Second", maxWords: null, audio: audio("q2"), options: [] },
      { attemptQuestionId: Q1, questionType: "Single", position: 1, content: "First", maxWords: null, audio: audio("q1"),
        options: [{ optionId: OPT, position: 1, label: "A", content: "Heap", audio: audio("a") }] },
    ],
  } as unknown as AttemptSnapshot;
}
const wav = (text: string) => new Response(new TextEncoder().encode(text), { headers: { "content-type": "binary/octet-stream" } });

describe("exam audio cache", () => {
  it("downloads every clip once, questions in order, and serves them from memory", async () => {
    let now = 1_000_000;
    const read = vi.fn(async () => snapshot(now));
    const download = vi.fn(async (url: string) => wav(new URL(url).pathname));
    const cache = createExamAudioCache({ read, download, now: () => now, concurrency: 1 });
    await cache.prepare(ATTEMPT);
    expect(download.mock.calls.map(([url]) => new URL(url).pathname)).toEqual(["/q1.wav", "/q1.wav".replace("q1", "a"), "/q2.wav"]);
    now += 60 * 60_000; // Long after every link has expired.
    const clip = await cache.get(ATTEMPT, Q1, OPT);
    expect(new TextDecoder().decode(clip!.bytes)).toBe("/a.wav");
    expect(clip!.type).toBe("audio/wav");
    expect(download).toHaveBeenCalledTimes(3);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("reads fresh links when the storage host refuses an expired signature", async () => {
    const now = 1_000_000;
    let version = 1;
    const read = vi.fn(async () => snapshot(now, version++));
    const download = vi.fn(async (url: string) => url.endsWith("v=1") ? new Response("expired", { status: 403 }) : wav("ok"));
    const cache = createExamAudioCache({ read, download, now: () => now });
    await cache.prepare(ATTEMPT);
    expect(read).toHaveBeenCalledTimes(2);
    expect(new TextDecoder().decode((await cache.get(ATTEMPT, Q2))!.bytes)).toBe("ok");
  });

  it("refuses another attempt, and forgets everything when cleared", async () => {
    const cache = createExamAudioCache({ read: async () => snapshot(0), download: async () => wav("x"), now: () => 0 });
    await cache.prepare(ATTEMPT);
    expect(await cache.get("11111111-1111-4111-8111-111111111111", Q1)).toBeNull();
    cache.clear();
    expect(await cache.get(ATTEMPT, Q1)).toBeNull();
    expect(cache.attemptId()).toBeNull();
  });

  it("never downloads a link that is not HTTPS", async () => {
    const download = vi.fn(async () => wav("x"));
    const plain = { ...snapshot(0) };
    plain.questions = plain.questions.map(q => ({ ...q, options: [], audio: q.audio && { ...q.audio, url: q.audio.url.replace("https:", "http:") } }));
    const cache = createExamAudioCache({ read: async () => plain, download, now: () => 0 });
    await cache.prepare(ATTEMPT);
    expect(download).not.toHaveBeenCalled();
    expect(await cache.get(ATTEMPT, Q1)).toBeNull();
  });

  it("takes plain-HTTP clips only from a development host it was given", async () => {
    const now = 1_000_000;
    const local = (name: string) => ({ url: `http://127.0.0.1:4000/media/audio/${name}.wav`, expiresAt: new Date(now + 600_000).toISOString() });
    const read = vi.fn(async () => ({
      attemptId: ATTEMPT,
      questions: [{ attemptQuestionId: Q1, questionType: "Single", position: 1, content: "First", maxWords: null, audio: local("q1"), options: [] }],
    }) as unknown as AttemptSnapshot);
    const download = vi.fn(async (url: string) => wav(new URL(url).pathname));

    const refused = createExamAudioCache({ read, download, now: () => now });
    await refused.prepare(ATTEMPT);
    expect(await refused.get(ATTEMPT, Q1)).toBeNull();
    expect(download).not.toHaveBeenCalled();

    const allowed = createExamAudioCache({ read, download, now: () => now, httpHosts: ["127.0.0.1:4000"] });
    await allowed.prepare(ATTEMPT);
    expect(new TextDecoder().decode((await allowed.get(ATTEMPT, Q1))!.bytes)).toBe("/media/audio/q1.wav");
  });
});
