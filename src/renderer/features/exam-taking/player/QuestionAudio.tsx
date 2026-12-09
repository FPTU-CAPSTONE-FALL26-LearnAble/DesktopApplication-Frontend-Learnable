import { useEffect, useRef, useState } from "react";
import { Loader2, Square, Volume2 } from "lucide-react";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { Button } from "@/shared/ui/primitives/button";
import type { QuestionActionSlots } from "@/shared/ui/patterns/exam/AssessmentPlayer";
import { announce } from "@/shared/a11y/announcer";
import { cues } from "@/lib/audio/cues";
import { createClipLoader, screenReaderActive, type ClipLoader } from "@/api/examAudio";
import { examPlayer } from "@/strings";
import { rulesFor } from "../question-types/rules";

type Playing = { key: string; state: "loading" | "playing" } | null;

/**
 * With a screen reader running, how long a question's clip waits before it starts by itself: time for the screen
 * reader to read the question it just opened. The app cannot know when the screen reader is done.
 */
export const AUTO_AUDIO_DELAY_MS = 2000;

/**
 * Ctrl+1 … Ctrl+4 play options A–D, next to Ctrl+5 for the question. Not Alt+number: admins often give those to
 * choosing an option (FR-52), and the student's own shortcuts win.
 */
const OPTION_KEYS = ["Digit1", "Digit2", "Digit3", "Digit4"];

/**
 * The exam service's recorded audio for the open question and its options. With a screen reader running, the question's
 * audio starts by itself each time a question opens. Anyone can play it again (its speaker button or Ctrl+5), play one
 * option (its speaker button or Ctrl+1–4) without choosing it, or hear the question and then every option (Ctrl+Shift+5).
 * Esc stops. Opening another question, or leaving the questions, stops it too.
 */
export function useQuestionAudio(snapshot: AttemptSnapshot, questionId: string | null, loader?: ClipLoader) {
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
  /** Bumped when a clip is replaced: a clip still loading for an older ticket is dropped. */
  const request = useRef(0);
  /** Bumped by every request from the student: a run of clips (Ctrl+Shift+5) stops at the next one. */
  const sequence = useRef(0);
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
  };

  const stop = () => {
    sequence.current++;
    halt();
    setPlaying(null);
  };

  /** Plays one clip; resolves once it ends (true) or is cut off, missing or refused (false). */
  const playClip = async (key: string, load: () => Promise<string | null>, quiet = false): Promise<boolean> => {
    halt();
    const ticket = request.current;
    setPlaying({ key, state: "loading" });
    const url = await load();
    if (ticket !== request.current) return false;
    if (!url) {
      setPlaying(null);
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

  const clipOf = (optionId?: string) => {
    if (!question) return null;
    const link = optionId ? options.find(o => o.optionId === optionId)?.audio ?? null : question.audio;
    return () => clipsRef.current
      ? clipsRef.current.load({ attemptId: snapshot.attemptId, questionId: question.attemptQuestionId, optionId, link })
      : Promise.resolve(null);
  };

  /** `quiet`: started by itself, so a missing clip is not reported. */
  const play = async (optionId?: string, quiet = false) => {
    const load = clipOf(optionId);
    if (!load) return;
    sequence.current++;
    await playClip(optionId ?? "question", load, quiet);
  };

  /** The question's clip, then each option's in order; any other request, or Esc, ends the run. */
  const playAll = async () => {
    if (!question) return;
    const run = ++sequence.current;
    const keys = [...(question.audio ? [undefined] : []), ...options.filter(o => o.audio).map(o => o.optionId)];
    if (!keys.length) { announce(examPlayer.audioUnavailable); return; }
    for (const optionId of keys) {
      await playClip(optionId ?? "question", clipOf(optionId)!);
      if (run !== sequence.current) return;
    }
  };

  const playScenario = async () => {
    if (!scenarioAudio) return;
    sequence.current++;
    await playClip(
      "scenario",
      () => clipsRef.current ? clipsRef.current.load({ attemptId: snapshot.attemptId, scenario: true, link: scenarioAudio }) : Promise.resolve(null),
    );
  };

  const latest = useRef({ play, playAll, stop, playing, options });
  latest.current = { play, playAll, stop, playing, options };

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

  // Ctrl+5 (BR-19 "replay") plays the question's audio again, Ctrl+Shift+5 the question and then every option, Ctrl+1–4
  // one option without choosing it. Esc stops, and is taken from the page only while something plays.
  useEffect(() => {
    if (!question) return;
    const onKey = (event: KeyboardEvent) => {
      const { play, playAll, stop, playing, options } = latest.current;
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
      const position = event.shiftKey ? -1 : OPTION_KEYS.indexOf(event.code);
      if (position < 0 || position >= options.length) return;
      event.preventDefault();
      void play(options[position].optionId);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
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
