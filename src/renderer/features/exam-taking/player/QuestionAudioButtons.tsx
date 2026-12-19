import { Loader2, Square, Volume2 } from "lucide-react";
import { Button } from "@/shared/ui/primitives/button";
import type { QuestionActionSlots } from "@/shared/ui/patterns/exam/AssessmentPlayer";
import { examPlayer } from "@/strings";
import { rulesFor } from "../question-types/rules";
import { OPTION_KEYS, type QuestionAudioPlayer } from "./QuestionAudio";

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
