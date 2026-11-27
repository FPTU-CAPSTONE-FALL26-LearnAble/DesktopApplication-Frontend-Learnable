import { useEffect, useMemo, useRef, useState } from "react";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { Button } from "@/shared/ui/primitives/button";
import { announce } from "@/shared/a11y/announcer";
import { createClipLoader, screenReaderActive, type ClipLoader } from "@/api/examAudio";
import { examPlayerStrings } from "../strings";

type Playing = { key: string; state: "loading" | "playing" } | null;

/**
 * The exam service's recorded audio for the open question and its options. With a screen reader running, the question's
 * audio starts by itself each time a question opens; anyone can play it again (button or Ctrl+5) or play one option.
 * Opening another question, or leaving the questions, stops it.
 */
export function useQuestionAudio(snapshot: AttemptSnapshot, questionId: string | null, loader?: ClipLoader) {
  const clips = useMemo(() => loader ?? createClipLoader(), [loader, snapshot.attemptId]);
  useEffect(() => () => clips.dispose(), [clips]);
  const audio = useRef<HTMLAudioElement | null>(null);
  const request = useRef(0);
  const [playing, setPlaying] = useState<Playing>(null);
  const question = questionId ? snapshot.questions.find(q => q.attemptQuestionId === questionId) ?? null : null;

  const stop = () => {
    request.current++;
    audio.current?.pause();
    audio.current = null;
    setPlaying(null);
  };

  /** `quiet`: started by itself, so a missing clip is not reported. */
  const play = async (optionId?: string, quiet = false) => {
    if (!question) return;
    stop();
    const ticket = request.current;
    const key = optionId ?? "question";
    const link = optionId ? question.options.find(o => o.optionId === optionId)?.audio ?? null : question.audio;
    setPlaying({ key, state: "loading" });
    const url = await clips.load({ attemptId: snapshot.attemptId, questionId: question.attemptQuestionId, optionId, link });
    if (ticket !== request.current) return;
    if (!url) {
      setPlaying(null);
      if (!quiet) announce(examPlayerStrings.audioUnavailable);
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

  // A new question: stop what was playing, and start this one's audio for a screen-reader user.
  useEffect(() => {
    stop();
    if (!question?.audio) return;
    let cancelled = false;
    void screenReaderActive().then(active => { if (active && !cancelled) void play(undefined, true); });
    return () => { cancelled = true; stop(); };
  }, [question?.attemptQuestionId]);

  // Ctrl+5 (BR-19 "replay") plays the question's audio again. Only that combination is taken from the page.
  const playRef = useRef(play);
  playRef.current = play;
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

  return { question, playing, play, stop };
}

/** Buttons for the open question's recorded audio. Renders nothing when the question has none. */
export function QuestionAudioControls({ player }: { player: ReturnType<typeof useQuestionAudio> }) {
  const { question, playing, play, stop } = player;
  if (!question) return null;
  const options = [...question.options].sort((a, b) => a.position - b.position).filter(o => o.audio);
  if (!question.audio && !options.length) return null;
  const label = (key: string, idle: string) => playing?.key !== key ? idle
    : playing.state === "loading" ? examPlayerStrings.audioLoading : examPlayerStrings.stopAudio;
  const toggle = (key: string, optionId?: string) => () => { if (playing?.key === key) stop(); else void play(optionId); };
  return <div role="group" aria-label={examPlayerStrings.audioGroup} className="flex flex-wrap gap-2">
    {question.audio ? <Button type="button" variant="outline" onClick={toggle("question")}>
      {label("question", examPlayerStrings.playQuestionAudio)}
    </Button> : null}
    {options.map(option => <Button key={option.optionId} type="button" variant="outline"
      onClick={toggle(option.optionId, option.optionId)}>
      {label(option.optionId, examPlayerStrings.playOptionAudio(option.label))}
    </Button>)}
  </div>;
}
