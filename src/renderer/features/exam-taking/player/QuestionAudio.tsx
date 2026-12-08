import { useEffect, useRef, useState } from "react";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { Button } from "@/shared/ui/primitives/button";
import { announce } from "@/shared/a11y/announcer";
import { cues } from "@/lib/audio/cues";
import { createClipLoader, screenReaderActive, type ClipLoader } from "@/api/examAudio";
import { examPlayer } from "@/strings";

type Playing = { key: string; state: "loading" | "playing" } | null;

/**
 * With a screen reader running, how long a clip waits before it starts by itself: time for the screen reader to read
 * the question it just opened, or the option that just took focus. The app cannot know when the screen reader is done.
 */
export const AUTO_AUDIO_DELAY_MS = 2000;

/**
 * The exam service's recorded audio for the open question and its options. With a screen reader running, the question's
 * audio starts by itself each time a question opens; anyone can play it again (button or Ctrl+5) or play one option.
 * Opening another question, or leaving the questions, stops it.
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
  const request = useRef(0);
  const [playing, setPlaying] = useState<Playing>(null);
  // No "saved" tone or loading ticks over the recording the student is listening to.
  const listening = playing !== null;
  useEffect(() => {
    cues.hush(listening);
    return () => cues.hush(false);
  }, [listening]);
  const question = questionId ? snapshot.questions.find(q => q.attemptQuestionId === questionId) ?? null : null;
  const scenarioAudio = snapshot.scenario?.audio ?? null;

  const stop = () => {
    request.current++;
    audio.current?.pause();
    audio.current = null;
    setPlaying(null);
  };

  const playClip = async (key: string, load: () => Promise<string | null>, quiet = false) => {
    stop();
    const ticket = request.current;
    setPlaying({ key, state: "loading" });
    const url = await load();
    if (ticket !== request.current) return;
    if (!url) {
      setPlaying(null);
      if (!quiet) announce(examPlayer.audioUnavailable);
      return;
    }
    const element = new Audio(url);
    audio.current = element;
    const finished = () => { if (audio.current === element) { audio.current = null; setPlaying(null); } };
    element.onended = finished;
    element.onerror = finished;
    try {
      await element.play();
      if (ticket === request.current) setPlaying({ key, state: "playing" });
    } catch {
      if (ticket === request.current) { audio.current = null; setPlaying(null); }
    }
  };

  /** `quiet`: started by itself, so a missing clip is not reported. */
  const play = async (optionId?: string, quiet = false) => {
    if (!question) return;
    const key = optionId ?? "question";
    const link = optionId ? question.options.find(o => o.optionId === optionId)?.audio ?? null : question.audio;
    await playClip(
      key,
      () => clipsRef.current ? clipsRef.current.load({ attemptId: snapshot.attemptId, questionId: question.attemptQuestionId, optionId, link }) : Promise.resolve(null),
      quiet,
    );
  };

  const playScenario = async () => {
    if (!scenarioAudio) return;
    await playClip(
      "scenario",
      () => clipsRef.current ? clipsRef.current.load({ attemptId: snapshot.attemptId, scenario: true, link: scenarioAudio }) : Promise.resolve(null),
    );
  };

  const playRef = useRef(play);
  playRef.current = play;
  const stopRef = useRef(stop);
  stopRef.current = stop;
  const playingRef = useRef(playing);
  playingRef.current = playing;
  /** The question clip waiting for its pause; an option taking focus first cancels it. */
  const pendingQuestion = useRef<ReturnType<typeof setTimeout>>(undefined);

  // A new question: stop what was playing, and for a screen-reader user start this one's audio after the pause. Any
  // clip already started by then (an option took focus, or the student pressed play) is left alone.
  useEffect(() => {
    stop();
    if (!question?.audio) return;
    let cancelled = false;
    void screenReaderActive().then(active => {
      if (!active || cancelled) return;
      pendingQuestion.current = setTimeout(() => { if (!playingRef.current) void playRef.current(undefined, true); }, AUTO_AUDIO_DELAY_MS);
    });
    return () => { cancelled = true; clearTimeout(pendingQuestion.current); stop(); };
  }, [question?.attemptQuestionId]);

  // An option taking focus, with a screen reader running: its own clip plays once the screen reader has had a moment
  // to read the option's letter and text. Moving on stops it, so clips never pile up behind the student.
  useEffect(() => {
    if (!question || !question.options.some(o => o.audio)) return;
    let active = false;
    let pending: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    void screenReaderActive().then(on => { if (!cancelled) active = on; });
    const optionIn = (target: EventTarget | null) => {
      // The shared player ids each option control `<question element>-option-<optionId>`; option ids are UUIDs.
      const id = target instanceof Element ? target.closest('[id*="-option-"]')?.id ?? "" : "";
      return id ? question.options.find(o => id.endsWith(`-option-${o.optionId}`)) ?? null : null;
    };
    const onFocus = (event: FocusEvent) => {
      // Focus reaching the audio buttons themselves (to stop or replay) changes nothing.
      if (!active || (event.target instanceof Element && event.target.closest("[data-question-audio]"))) return;
      clearTimeout(pending);
      const option = optionIn(event.target);
      // Leaving an option for one with its own clip, or for anything else, stops that option's clip.
      if (playingRef.current && playingRef.current.key !== "question" && playingRef.current.key !== option?.optionId) stopRef.current();
      if (!option?.audio || playingRef.current?.key === option.optionId) return;
      clearTimeout(pendingQuestion.current);
      pending = setTimeout(() => void playRef.current(option.optionId, true), AUTO_AUDIO_DELAY_MS);
    };
    document.addEventListener("focusin", onFocus);
    return () => { cancelled = true; clearTimeout(pending); document.removeEventListener("focusin", onFocus); };
  }, [question?.attemptQuestionId]);

  // Ctrl+5 (BR-19 "replay") plays the question's audio again. Only that combination is taken from the page.
  useEffect(() => {
    if (!question) return;
    const onKey = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || event.key !== "5") return;
      event.preventDefault();
      void playRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [question?.attemptQuestionId]);

  return { question, scenarioAudio, playing, play, playScenario, stop };
}

/** Play/stop button for the shared exam scenario's recorded audio. Renders nothing when none exists. */
export function ScenarioAudioControl({ player }: { player: ReturnType<typeof useQuestionAudio> }) {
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

/** Buttons for the open question's recorded audio. Renders nothing when the question has none. */
export function QuestionAudioControls({ player }: { player: ReturnType<typeof useQuestionAudio> }) {
  const { question, playing, play, stop } = player;
  if (!question) return null;
  const options = [...question.options].sort((a, b) => a.position - b.position).filter(o => o.audio);
  if (!question.audio && !options.length) return null;
  const label = (key: string, idle: string) => playing?.key !== key ? idle
    : playing.state === "loading" ? examPlayer.audioLoading : examPlayer.stopAudio;
  const toggle = (key: string, optionId?: string) => () => { if (playing?.key === key) stop(); else void play(optionId); };
  return <div role="group" aria-label={examPlayer.audioGroup} data-question-audio className="flex flex-wrap gap-2">
    {question.audio ? <Button type="button" variant="outline" onClick={toggle("question")}>
      {label("question", examPlayer.playQuestionAudio)}
    </Button> : null}
    {options.map(option => <Button key={option.optionId} type="button" variant="outline"
      onClick={toggle(option.optionId, option.optionId)}>
      {label(option.optionId, examPlayer.playOptionAudio(option.label))}
    </Button>)}
  </div>;
}
