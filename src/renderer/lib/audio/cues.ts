import { createDebugLogger } from "@/lib/debug";

const log = createDebugLogger("cues");

/**
 * Short action tones (earcons) layered on top of the spoken feedback from announce(). Desktop only: the screen reader
 * still says what happened, the tone says it at once. Tones are synthesized with Web Audio, so there are no sound
 * files to ship, and each one is short and quiet so it does not drown out NVDA.
 */

export type CueName =
  | "select"
  | "deselect"
  | "next"
  | "previous"
  | "flag"
  | "unflag"
  | "saved"
  | "error"
  | "online"
  | "warning"
  | "gesture"
  | "submitted"
  | "loadingTick"
  | "ready"
  | "endOfQuestion"
  | "inFrame"
  | "outOfFrame";

export type Timbre = "soft" | "bright" | "square";

const WAVE: Record<Timbre, OscillatorType> = { soft: "sine", bright: "triangle", square: "square" };
/** A square wave carries far more energy than a sine at the same gain; this keeps the three equally loud. */
const LOUDNESS: Record<Timbre, number> = { soft: 1, bright: 1, square: 0.4 };

export interface Note {
  /** Hz. With `to`, the pitch slides from `freq` to `to` over the note. */
  readonly freq: number;
  readonly to?: number;
  /** Seconds from the start of the cue. */
  readonly at: number;
  readonly dur: number;
  /** 0..1 before the master volume. */
  readonly gain: number;
}

/** Every cue stays under ~350 ms; the frequent ones (select, move, gesture, saved) under 120 ms. */
export const CUES: Record<CueName, readonly Note[]> = {
  select: [{ freq: 1320, at: 0, dur: 0.05, gain: 0.7 }],
  deselect: [{ freq: 880, at: 0, dur: 0.05, gain: 0.6 }],
  next: [{ freq: 660, to: 880, at: 0, dur: 0.09, gain: 0.55 }],
  previous: [{ freq: 880, to: 660, at: 0, dur: 0.09, gain: 0.55 }],
  flag: [
    { freq: 784, at: 0, dur: 0.06, gain: 0.6 },
    { freq: 1047, at: 0.07, dur: 0.07, gain: 0.6 },
  ],
  unflag: [
    { freq: 1047, at: 0, dur: 0.06, gain: 0.55 },
    { freq: 784, at: 0.07, dur: 0.07, gain: 0.55 },
  ],
  saved: [{ freq: 1568, at: 0, dur: 0.06, gain: 0.35 }],
  error: [
    { freq: 392, at: 0, dur: 0.12, gain: 0.8 },
    { freq: 294, at: 0.13, dur: 0.18, gain: 0.8 },
  ],
  online: [
    { freq: 587, at: 0, dur: 0.08, gain: 0.6 },
    { freq: 880, at: 0.09, dur: 0.12, gain: 0.6 },
  ],
  warning: [
    { freq: 698, at: 0, dur: 0.08, gain: 0.75 },
    { freq: 698, at: 0.14, dur: 0.08, gain: 0.75 },
  ],
  gesture: [{ freq: 1760, at: 0, dur: 0.035, gain: 0.5 }],
  submitted: [
    { freq: 523, at: 0, dur: 0.22, gain: 0.5 },
    { freq: 659, at: 0.07, dur: 0.22, gain: 0.5 },
    { freq: 784, at: 0.14, dur: 0.28, gain: 0.55 },
  ],
  loadingTick: [{ freq: 1175, at: 0, dur: 0.03, gain: 0.25 }],
  ready: [
    { freq: 880, at: 0, dur: 0.06, gain: 0.45 },
    { freq: 1175, at: 0.07, dur: 0.09, gain: 0.45 },
  ],
  /** After a question has been read through with its options: two falling notes, a full stop. */
  endOfQuestion: [
    { freq: 988, at: 0, dur: 0.09, gain: 0.5 },
    { freq: 659, at: 0.11, dur: 0.16, gain: 0.5 },
  ],
  /** Face entered good framing or stayed steady during the capture hold. */
  inFrame: [{ freq: 880, at: 0, dur: 0.05, gain: 0.35 }],
  /** Face drifted out of good framing: soft falling nudge so the student corrects right away. */
  outOfFrame: [{ freq: 523, to: 392, at: 0, dur: 0.08, gain: 0.4 }],
};

/**
 * Choosing an option plays its own note, A lowest: a rising major chord (C5 E5 G5 C6, then E6 G6), so a student who
 * chose while listening hears which one it was, and a later option sounds higher. Spoken words still say the letter.
 */
export const CHOICE_NOTES: readonly number[] = [523, 659, 784, 1047, 1319, 1568];

/** The note for the option at `position` (0 = A): chosen is a clear 80 ms note, unchosen the same note short and soft. */
export function choiceNotes(position: number, chosen: boolean): readonly Note[] {
  const freq = CHOICE_NOTES[Math.min(Math.max(0, position), CHOICE_NOTES.length - 1)]!;
  return chosen ? [{ freq, at: 0, dur: 0.08, gain: 0.7 }] : [{ freq, at: 0, dur: 0.04, gain: 0.4 }];
}

/** Loads shorter than this make no sound at all. */
export const LOADING_QUIET_MS = 800;
/** While loading, one soft tick this often. */
export const LOADING_TICK_MS = 2000;

export interface CueOptions {
  enabled: boolean;
  /** 0..1 */
  volume: number;
  timbre: Timbre;
}

/** The parts of AudioContext the player uses, so tests can pass a fake. */
export interface CueAudioContext {
  readonly currentTime: number;
  readonly destination: AudioNode;
  readonly state: AudioContextState;
  resume(): Promise<void>;
  createOscillator(): OscillatorNode;
  createGain(): GainNode;
  setSinkId?: (sinkId: string) => Promise<void>;
}

export interface CuePlayer {
  play(name: CueName): void;
  /** The option at `position` (0 = A) was chosen, or unchosen: its own note (see CHOICE_NOTES). */
  choice(position: number, chosen: boolean): void;
  /** Starts the "still loading" ticks; call the result when loading ends (a "ready" tone plays only if it ticked). */
  startLoading(): (outcome?: "ready" | "error" | "silent") => void;
  /** A tone that rises over `ms` (the fist held to submit). Call the result to cut it short. */
  startHold(ms: number): () => void;
  configure(patch: Partial<CueOptions>): void;
  options(): CueOptions;
  /** While a listening question's audio plays, the routine tones (saved, loading ticks) stay quiet. */
  hush(on: boolean): void;
  /** Plays through the speaker picked in the device check. "" or "default" is the system speaker. */
  setOutputDevice(deviceId: string): Promise<void>;
}

type Timers = {
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (id: unknown) => void;
  setInterval: (fn: () => void, ms: number) => unknown;
  clearInterval: (id: unknown) => void;
};

const browserTimers: Timers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (id) => globalThis.clearInterval(id as ReturnType<typeof setInterval>),
};

export function createCuePlayer(
  makeContext: () => CueAudioContext | null = () =>
    typeof AudioContext === "undefined" ? null : (new AudioContext() as unknown as CueAudioContext),
  timers: Timers = browserTimers,
): CuePlayer {
  let ctx: CueAudioContext | null = null;
  let opts: CueOptions = { enabled: true, volume: 0.6, timbre: "soft" };
  let hushed = false;

  const context = (): CueAudioContext | null => {
    if (!ctx) ctx = makeContext();
    if (ctx?.state === "suspended") void ctx.resume().catch(() => undefined);
    return ctx;
  };

  const tone = (c: CueAudioContext, note: Note, start: number, master: number) => {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = WAVE[opts.timbre];
    const t0 = start + note.at;
    const t1 = t0 + note.dur;
    osc.frequency.setValueAtTime(note.freq, t0);
    if (note.to) osc.frequency.exponentialRampToValueAtTime(note.to, t1);
    // 5 ms attack, exponential release: no clicks, and short tails so tones never pile up under speech.
    const peak = Math.max(0.0001, note.gain * master * LOUDNESS[opts.timbre]);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t1);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(t0);
    osc.stop(t1 + 0.02);
    return { osc, gain };
  };

  // Softer overall than full scale: tones sit under the screen reader's voice.
  const master = () => opts.volume * 0.35;

  const notes = (list: readonly Note[]) => {
    if (!opts.enabled || opts.volume <= 0) return;
    const c = context();
    if (!c) return;
    const now = c.currentTime;
    for (const note of list) tone(c, note, now, master());
  };

  const play = (name: CueName) => {
    if (hushed && (name === "saved" || name === "loadingTick")) return;
    notes(CUES[name]);
  };

  return {
    play,
    choice: (position, chosen) => notes(choiceNotes(position, chosen)),
    startLoading() {
      let ticked = false;
      let interval: unknown;
      const quiet = timers.setTimeout(() => {
        ticked = true;
        play("loadingTick");
        interval = timers.setInterval(() => play("loadingTick"), LOADING_TICK_MS);
      }, LOADING_QUIET_MS);
      let done = false;
      return (outcome = "ready") => {
        if (done) return;
        done = true;
        timers.clearTimeout(quiet);
        if (interval !== undefined) timers.clearInterval(interval);
        if (outcome === "error") play("error");
        else if (outcome === "ready" && ticked) play("ready");
      };
    },
    startHold(ms) {
      if (!opts.enabled || opts.volume <= 0) return () => undefined;
      const c = context();
      if (!c) return () => undefined;
      const now = c.currentTime;
      const { osc, gain } = tone(c, { freq: 330, to: 990, at: 0, dur: ms / 1000, gain: 0.35 }, now, master());
      let stopped = false;
      return () => {
        if (stopped) return;
        stopped = true;
        const t = c.currentTime;
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
        try {
          osc.stop(t + 0.05);
        } catch {
          /* already stopped at its natural end */
        }
      };
    },
    configure(patch) {
      opts = { ...opts, ...patch, volume: Math.min(1, Math.max(0, patch.volume ?? opts.volume)) };
    },
    options: () => opts,
    hush(on) {
      hushed = on;
    },
    async setOutputDevice(deviceId) {
      const c = context();
      if (!c?.setSinkId) return;
      try {
        await c.setSinkId(deviceId === "default" ? "" : deviceId);
      } catch (error) {
        log("setSinkId failed", error);
      }
    },
  };
}

/** The app-wide player. */
export const cues: CuePlayer = createCuePlayer();
