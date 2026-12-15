import { useEffect, useRef, useState } from "react";
import { Loader2, Square, Volume2 } from "lucide-react";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { Button } from "@/shared/ui/primitives/button";
import type { QuestionActionSlots } from "@/shared/ui/patterns/exam/AssessmentPlayer";
import { announce } from "@/shared/a11y/announcer";
import { cues } from "@/lib/audio/cues";
import { createClipLoader, screenReaderActive, type ClipLoader } from "@/api/examAudio";
import { speakAndWait } from "@/features/a11y-profile";
import { examPlayer } from "@/strings";
import { rulesFor } from "../question-types/rules";
import { LEAD_IN_KEY, plainText, questionIntro, questionText, readingPlan } from "./questionReading";

type Playing = { key: string; state: "loading" | "playing" } | null;

/**
 * With a screen reader running, how long a question's clip waits before it starts by itself: time for the screen
 * reader to read the question it just opened. The app cannot know when the screen reader is done.
 */
export const AUTO_AUDIO_DELAY_MS = 2000;

/** Room for the end tone before the end line is said over it. */
const END_TONE_MS = 320;

/**
 * Ctrl+1 … Ctrl+4 play options A–D, next to Ctrl+5 for the question. Not Alt+number: admins often give those to
 * choosing an option (FR-52), and the student's own shortcuts win.
 */
const OPTION_KEYS = ["Digit1", "Digit2", "Digit3", "Digit4"];

/**
 * The exam service's recorded audio for the open question and its options. With a screen reader running, the question's
 * audio starts by itself each time a question opens. Anyone can play it again (its speaker button or Ctrl+5), play one
 * option (its speaker button or Ctrl+1–4) without choosing it; where there is no recording, the computer voice reads
 * the text instead (a coding question's whole problem and samples), or hear the question read through (Ctrl+Shift+5): its
 * number and kind and how many options it has, the question, "Option A" before each option, then an end tone and line.
 * While it reads, Ctrl+1–4 jumps to that option and reads on, Ctrl+Right / Ctrl+Left skip to the next or previous
 * option, and Ctrl+Enter chooses the option being read (also after Ctrl+1–4 played one alone) without stopping.
 * Esc stops. Opening another question, or leaving the questions, stops it too.
 *
 * `choose` chooses an option of the open question (selects it, or toggles it in a multiple-response question) and says
 * so; the option's own note plays with the choice.
 */
export function useQuestionAudio(
  snapshot: AttemptSnapshot,
  questionId: string | null,
  loader?: ClipLoader,
  choose?: (optionId: string) => void,
) {
  // Created and disposed by the same effect: a disposed loader never loads again, and React may run an effect's
  // cleanup and then the effect again on the same component (StrictMode in development does it on every mount).
  const clipsRef = useRef<ClipLoader | null>(loader ?? null);
  useEffect(() => {
    if (loader) { clipsRef.current = loader; return; }
    const owned = createClipLoader();
    clipsRef.current = owned;
    return () => { owned.dispose(); if (clipsRef.current === owned) clipsRef.current = null; };
  }, [loader, snapshot.attemptId]);
  const audio = useRef<HTMLAudioElement | null>(null);
  /** Settles the clip now playing: true when it played through, false when it was cut off. */
  const settle = useRef<((finished: boolean) => void) | null>(null);
  /** Cuts off the computer voice saying a lead-in, while one is being said. */
  const speaking = useRef<(() => void) | null>(null);
  /** Bumped when a clip is replaced: a clip still loading for an older ticket is dropped. */
  const request = useRef(0);
  /** Bumped by every request from the student: a run of clips (Ctrl+Shift+5) stops at the next one. */
  const sequence = useRef(0);
  /** The read-through under way: its `sequence` ticket and the section (0 the question, n option n) it is reading. */
  const reading = useRef<{ run: number; section: number; options: { optionId: string; label: string }[] } | null>(null);
  const [playing, setPlaying] = useState<Playing>(null);
  // No "saved" tone or loading ticks over the recording the student is listening to.
  const listening = playing !== null;
  useEffect(() => {
    cues.hush(listening);
    return () => cues.hush(false);
  }, [listening]);
  const question = questionId ? snapshot.questions.find(q => q.attemptQuestionId === questionId) ?? null : null;
  const scenarioAudio = snapshot.scenario?.audio ?? null;
  const options = question ? [...question.options].sort((a, b) => a.position - b.position) : [];

  const halt = () => {
    request.current++;
    audio.current?.pause();
    audio.current = null;
    settle.current?.(false);
    settle.current = null;
    speaking.current?.();
    speaking.current = null;
  };

  const stop = () => {
    sequence.current++;
    halt();
    setPlaying(null);
  };

  /**
   * Plays one clip; resolves once it ends (true) or is cut off, missing or refused (false). A missing clip with a
   * `fallback` has the fallback said instead, and resolves as the saying does.
   */
  const playClip = async (key: string, load: () => Promise<string | null>, quiet = false, fallback?: string): Promise<boolean> => {
    halt();
    const ticket = request.current;
    setPlaying({ key, state: "loading" });
    const url = await load();
    if (ticket !== request.current) return false;
    if (!url) {
      setPlaying(null);
      if (fallback) return say(key, fallback);
      if (!quiet) announce(examPlayer.audioUnavailable);
      return false;
    }
    const element = new Audio(url);
    audio.current = element;
    const ended = new Promise<boolean>(resolve => {
      const finish = (finished: boolean) => {
        if (audio.current === element) { audio.current = null; setPlaying(null); }
        if (settle.current === finish) settle.current = null;
        resolve(finished);
      };
      settle.current = finish;
      element.onended = () => finish(true);
      element.onerror = () => finish(false);
    });
    try {
      await element.play();
      if (ticket === request.current) setPlaying({ key, state: "playing" });
    } catch {
      if (ticket === request.current) { audio.current = null; setPlaying(null); settle.current?.(false); }
      return false;
    }
    return ended;
  };

  /** Says one line with the computer voice in the run; resolves true once said through, false when cut off. */
  const say = async (key: string, text: string): Promise<boolean> => {
    halt();
    const ticket = request.current;
    setPlaying({ key, state: "playing" });
    const step = speakAndWait(text);
    speaking.current = step.cancel;
    const finished = await step.done;
    if (ticket === request.current) { speaking.current = null; setPlaying(null); }
    return finished;
  };

  const clipOf = (optionId?: string) => {
    if (!question) return null;
    const link = optionId ? options.find(o => o.optionId === optionId)?.audio ?? null : question.audio;
    return () => clipsRef.current
      ? clipsRef.current.load({ attemptId: snapshot.attemptId, questionId: question.attemptQuestionId, optionId, link })
      : Promise.resolve(null);
  };

  /** What the computer voice says for a clip the student asked for that cannot be played. */
  const textOf = (optionId?: string) => {
    if (!question) return undefined;
    if (!optionId) return `${questionIntro(snapshot, question)} ${questionText(question)}`;
    const option = options.find(o => o.optionId === optionId);
    return option ? `${examPlayer.readingOption(option.label)} ${plainText(option.content)}` : undefined;
  };

  /**
   * `quiet`: started by itself, so a missing clip is not reported and nothing is read in its place. Asked for, a
   * missing recording is replaced by its text in the computer voice.
   */
  const play = async (optionId?: string, quiet = false) => {
    const load = clipOf(optionId);
    if (!load) return;
    sequence.current++;
    await playClip(optionId ?? "question", load, quiet, quiet ? undefined : textOf(optionId));
  };

  /**
   * Reads the question through (see readingPlan). A recording that cannot be played is replaced by its text in the
   * computer voice, so the run never goes silent. Any other request, or Esc, ends the run.
   */
  const playAll = async (fromSection = 0) => {
    if (!question) return;
    const run = ++sequence.current;
    const plan = readingPlan(snapshot, question);
    const own = { run, section: fromSection, options: plan.options };
    reading.current = own;
    const done = () => { if (reading.current === own) reading.current = null; };
    for (const step of plan.steps) {
      if (step.section < fromSection) continue;
      own.section = step.section;
      if (step.kind === "say") {
        await say(step.key, step.text);
      } else {
        const played = await playClip(step.key, clipOf(step.optionId)!, true);
        if (run !== sequence.current) return done();
        if (!played) await say(step.key, step.fallback);
      }
      if (run !== sequence.current) return done();
    }
    own.section = plan.options.length + 1;
    // Still "playing" through the tone, so Esc can end the run there too.
    setPlaying({ key: LEAD_IN_KEY, state: "playing" });
    cues.play("endOfQuestion");
    await new Promise(resolve => setTimeout(resolve, END_TONE_MS));
    if (run !== sequence.current) return done();
    await say("question", plan.end);
    done();
  };

  /** The read-through still running, if any: another request has not replaced it. */
  const activeReading = () => reading.current && reading.current.run === sequence.current ? reading.current : null;

  /**
   * Chooses the option the student is hearing: the one being read through, or the one Ctrl+1–4 is playing alone.
   * Playback goes on. False when no option is being heard.
   */
  const chooseHeard = (): boolean => {
    if (!choose) return false;
    const run = activeReading();
    const heard = run && run.section >= 1 && run.section <= run.options.length
      ? run.options[run.section - 1]
      : options.find(o => o.optionId === playing?.key);
    if (!heard) return false;
    choose(heard.optionId);
    return true;
  };

  const playScenario = async () => {
    if (!scenarioAudio) return;
    sequence.current++;
    await playClip(
      "scenario",
      () => clipsRef.current ? clipsRef.current.load({ attemptId: snapshot.attemptId, scenario: true, link: scenarioAudio }) : Promise.resolve(null),
    );
  };

  const latest = useRef({ play, playAll, stop, playing, options, activeReading, chooseHeard });
  latest.current = { play, playAll, stop, playing, options, activeReading, chooseHeard };

  // A new question: stop what was playing, and for a screen-reader user start this one's audio after the pause. Any
  // clip already started by then (the student pressed play) is left alone.
  useEffect(() => {
    stop();
    if (!question?.audio) return;
    let cancelled = false;
    let pending: ReturnType<typeof setTimeout> | undefined;
    void screenReaderActive().then(active => {
      if (!active || cancelled) return;
      pending = setTimeout(() => { if (!latest.current.playing) void latest.current.play(undefined, true); }, AUTO_AUDIO_DELAY_MS);
    });
    return () => { cancelled = true; clearTimeout(pending); stop(); };
  }, [question?.attemptQuestionId]);

  // Ctrl+5 (BR-19 "replay") plays the question's audio again, Ctrl+Shift+5 reads it through, Ctrl+1–4 plays one option
  // without choosing it (or, while reading through, jumps there and reads on). Ctrl+Enter chooses the option heard,
  // Ctrl+Right / Ctrl+Left skip while reading through. Esc stops. Heard before the page (capture), and taken from it only
  // when acted on: an option's radio would otherwise also move on Ctrl+arrow.
  useEffect(() => {
    if (!question) return;
    const take = (event: KeyboardEvent) => { event.preventDefault(); event.stopPropagation(); };
    const onKey = (event: KeyboardEvent) => {
      const { play, playAll, stop, playing, options, activeReading, chooseHeard } = latest.current;
      if (event.key === "Escape" && playing && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
        stop();
        return;
      }
      if (event.metaKey) return;
      if (!event.ctrlKey || event.altKey) return;
      if (event.code === "Digit5") {
        event.preventDefault();
        void (event.shiftKey ? playAll() : play());
        return;
      }
      if (event.shiftKey) return;
      const run = activeReading();
      if (event.code === "Enter" || event.code === "NumpadEnter") {
        if (chooseHeard()) take(event);
        return;
      }
      if (event.code === "ArrowRight" || event.code === "ArrowLeft") {
        if (!run) return;
        take(event);
        const section = event.code === "ArrowRight" ? run.section + 1 : Math.max(0, run.section - 1);
        void playAll(Math.min(section, run.options.length + 1));
        return;
      }
      const position = OPTION_KEYS.indexOf(event.code);
      if (position < 0 || position >= options.length) return;
      event.preventDefault();
      void (run ? playAll(position + 1) : play(options[position].optionId));
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [question?.attemptQuestionId]);

  return { question, options, scenarioAudio, playing, play, playAll, playScenario, stop };
}

type QuestionAudioPlayer = ReturnType<typeof useQuestionAudio>;

/** Choice questions show their speakers inside the question; the others keep a button above it. */
const isChoice = (player: QuestionAudioPlayer) => Boolean(player.question && rulesFor(player.question).choosesOptions);

/** Speaker button for one clip: plays it, or stops it while it plays. */
function ClipButton({ player, clip, optionId, idle, shortcut, inTabOrder }: {
  player: QuestionAudioPlayer; clip: string; optionId?: string; idle: string; shortcut?: string; inTabOrder: boolean;
}) {
  const state = player.playing?.key === clip ? player.playing.state : null;
  const label = state === "loading" ? examPlayer.audioLoading : state === "playing" ? examPlayer.stopAudio : idle;
  return <Button type="button" variant="ghost" size="icon-exam" data-question-audio
    // Option speakers stay out of the Tab order, so the options remain one stop; Ctrl+1–4 reach them from the keyboard.
    tabIndex={inTabOrder ? undefined : -1}
    aria-label={label} aria-keyshortcuts={shortcut} title={shortcut ? `${label} (${shortcut.replace("Control", "Ctrl")})` : label}
    className={state ? "bg-player-accent-soft text-player-accent-soft-foreground" : "text-muted-foreground hover:text-foreground"}
    onClick={() => { if (state) player.stop(); else void player.play(optionId); }}>
    {state === "loading" ? <Loader2 aria-hidden className="animate-spin motion-reduce:animate-none" />
      : state === "playing" ? <Square aria-hidden className="fill-current" /> : <Volume2 aria-hidden />}
  </Button>;
}

/** Speaker buttons the shared player places beside a choice question's text and at the end of each option's row. */
export function questionAudioActions(player: QuestionAudioPlayer): QuestionActionSlots {
  const question = player.question;
  if (!question || !isChoice(player)) return {};
  return {
    stem: id => id === question.attemptQuestionId && question.audio
      ? <ClipButton player={player} clip="question" idle={examPlayer.listenQuestion} shortcut="Control+5" inTabOrder />
      : null,
    option: (id, optionId) => {
      if (id !== question.attemptQuestionId) return null;
      const index = player.options.findIndex(o => o.optionId === optionId);
      const option = player.options[index];
      if (!option?.audio) return null;
      return <ClipButton player={player} clip={optionId} optionId={optionId} idle={examPlayer.listenOption(option.label)}
        shortcut={index < OPTION_KEYS.length ? `Control+${index + 1}` : undefined} inTabOrder={false} />;
    },
  };
}

/** Play/stop button for the shared exam scenario's recorded audio. Renders nothing when none exists. */
export function ScenarioAudioControl({ player }: { player: QuestionAudioPlayer }) {
  const { scenarioAudio, playing, playScenario, stop } = player;
  if (!scenarioAudio) return null;
  const active = playing?.key === "scenario";
  const label = !active ? examPlayer.playScenarioAudio
    : playing.state === "loading" ? examPlayer.audioLoading : examPlayer.stopAudio;
  return <div data-question-audio>
    <Button type="button" variant="outline" size="exam" onClick={() => { if (active) stop(); else void playScenario(); }}>
      {label}
    </Button>
  </div>;
}

/**
 * The question's audio button above an essay or coding question, which have no speaker beside their text. Renders
 * nothing for choice questions (see questionAudioActions) and for questions without audio.
 */
export function QuestionAudioControls({ player }: { player: QuestionAudioPlayer }) {
  const { question, playing, play, stop } = player;
  if (!question?.audio || isChoice(player)) return null;
  const label = playing?.key !== "question" ? examPlayer.playQuestionAudio
    : playing.state === "loading" ? examPlayer.audioLoading : examPlayer.stopAudio;
  return <div role="group" aria-label={examPlayer.audioGroup} data-question-audio className="flex flex-wrap gap-2">
    <Button type="button" variant="outline" onClick={() => { if (playing?.key === "question") stop(); else void play(); }}>
      {label}
    </Button>
  </div>;
}
