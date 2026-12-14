import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHOICE_NOTES, CUES, LOADING_QUIET_MS, LOADING_TICK_MS, choiceNotes, createCuePlayer, type CueAudioContext } from "./cues";

function fakeContext() {
  const starts: number[] = [];
  const param = () => ({
    value: 0.1,
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  });
  const ctx = {
    currentTime: 0,
    state: "running",
    destination: {},
    resume: vi.fn(async () => undefined),
    createOscillator: () => ({
      type: "sine",
      frequency: param(),
      connect: vi.fn(),
      start: (t: number) => starts.push(t),
      stop: vi.fn(),
    }),
    createGain: () => ({ gain: param(), connect: vi.fn() }),
  };
  return { ctx: ctx as unknown as CueAudioContext, starts };
}

const timers = {
  setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
  clearTimeout: (id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>),
  setInterval: (fn: () => void, ms: number) => setInterval(fn, ms),
  clearInterval: (id: unknown) => clearInterval(id as ReturnType<typeof setInterval>),
};

describe("cue player", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("plays one oscillator per note", () => {
    const { ctx, starts } = fakeContext();
    const player = createCuePlayer(() => ctx, timers);
    player.play("flag");
    expect(starts).toHaveLength(CUES.flag.length);
  });

  it("plays nothing when turned off or at zero volume", () => {
    const { ctx, starts } = fakeContext();
    const player = createCuePlayer(() => ctx, timers);
    player.configure({ enabled: false });
    player.play("select");
    player.configure({ enabled: true, volume: 0 });
    player.play("select");
    expect(starts).toHaveLength(0);
  });

  it("is silent for a quick load", () => {
    const { ctx, starts } = fakeContext();
    const done = createCuePlayer(() => ctx, timers).startLoading();
    vi.advanceTimersByTime(LOADING_QUIET_MS - 1);
    done();
    vi.advanceTimersByTime(10_000);
    expect(starts).toHaveLength(0);
  });

  it("ticks during a slow load and says ready at the end", () => {
    const { ctx, starts } = fakeContext();
    const done = createCuePlayer(() => ctx, timers).startLoading();
    vi.advanceTimersByTime(LOADING_QUIET_MS + 2 * LOADING_TICK_MS);
    expect(starts).toHaveLength(3);
    done();
    expect(starts).toHaveLength(3 + CUES.ready.length);
    vi.advanceTimersByTime(10_000);
    expect(starts).toHaveLength(3 + CUES.ready.length);
  });

  it("plays the error tone when a load fails, even a quick one", () => {
    const { ctx, starts } = fakeContext();
    createCuePlayer(() => ctx, timers).startLoading()("error");
    expect(starts).toHaveLength(CUES.error.length);
  });

  it("does nothing without Web Audio", () => {
    const player = createCuePlayer(() => null, timers);
    expect(() => player.play("select")).not.toThrow();
    expect(() => player.startHold(5000)()).not.toThrow();
  });

  it("gives each option its own note, rising from A, and plays one oscillator for it", () => {
    expect([0, 1, 2, 3].map(position => choiceNotes(position, true)[0]!.freq)).toEqual(CHOICE_NOTES.slice(0, 4));
    expect(CHOICE_NOTES.slice(0, 4)).toEqual([...CHOICE_NOTES.slice(0, 4)].sort((a, b) => a - b));
    // Unchosen: the same note, shorter and softer. Past the last note, the highest is kept.
    const [off] = choiceNotes(1, false);
    expect(off).toMatchObject({ freq: CHOICE_NOTES[1] });
    expect(off!.dur).toBeLessThan(choiceNotes(1, true)[0]!.dur);
    expect(choiceNotes(20, true)[0]!.freq).toBe(CHOICE_NOTES.at(-1));
    const { ctx, starts } = fakeContext();
    createCuePlayer(() => ctx, timers).choice(2, true);
    expect(starts).toHaveLength(1);
  });
});
