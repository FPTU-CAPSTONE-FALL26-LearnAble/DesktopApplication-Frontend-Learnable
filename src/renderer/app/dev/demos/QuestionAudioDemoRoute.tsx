import { useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2, Square, Volume2 } from "lucide-react";
import { Button } from "@/shared/ui/primitives/button";
import { Kbd } from "@/shared/ui/primitives/kbd";
import { Label } from "@/shared/ui/primitives/label";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/primitives/radio-group";
import { cn } from "@/shared/ui/cn";

/**
 * Layout trial for a question's recorded audio (SCR-23). Compares the current controls (buttons above the question,
 * clips that start 2 s after focus) with speaker buttons beside the question and each option, plus keys that play an
 * option without choosing it. The computer voice stands in for the exam service's recorded clips.
 */

type Layout = "inline" | "current";
type Reveal = "always" | "hover";
type ClipKey = "question" | `option-${number}`;
type Playing = { key: ClipKey; state: "loading" | "playing" } | null;

const LETTERS = ["A", "B", "C", "D"] as const;
const QUESTION = {
  stem: "Which hardware component is considered the primary input device for alphanumeric text?",
  options: ["Keyboard", "Monitor", "Mouse", "Printer"],
};
const DELAYS = [0, 500, 1000, 2000] as const;
/** The exam service needs a moment to hand over a clip; the demo pretends the same. */
const LOAD_MS = 250;

const optionKey = (index: number): ClipKey => `option-${index}`;
const clipText = (key: ClipKey) => key === "question"
  ? QUESTION.stem
  : `${LETTERS[Number(key.slice(7))]}. ${QUESTION.options[Number(key.slice(7))]}`;
const clipName = (key: ClipKey) => key === "question" ? "the question" : `option ${LETTERS[Number(key.slice(7))]}`;

/** Speaks one clip; resolves when it ends or is cut off. Without a voice, waits about as long as reading it would. */
function speak(text: string, signal: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    if (signal.aborted) return resolve();
    const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
      const timer = setTimeout(resolve, 400 + text.length * 45);
      signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();
    signal.addEventListener("abort", () => { synth.cancel(); resolve(); }, { once: true });
    synth.cancel();
    synth.speak(utterance);
  });
}

function useClipPlayer(log: (entry: string) => void) {
  const [playing, setPlaying] = useState<Playing>(null);
  const controller = useRef<AbortController | null>(null);

  const stop = () => {
    controller.current?.abort();
    controller.current = null;
    setPlaying(null);
  };

  /** Plays the clips in order; a later call, or stop, cuts the rest off. */
  const play = async (keys: ClipKey[]) => {
    stop();
    const own = new AbortController();
    controller.current = own;
    for (const key of keys) {
      setPlaying({ key, state: "loading" });
      await new Promise(resolve => setTimeout(resolve, LOAD_MS));
      if (own.signal.aborted) return;
      setPlaying({ key, state: "playing" });
      log(`Playing ${clipName(key)}`);
      await speak(clipText(key), own.signal);
      if (own.signal.aborted) return;
    }
    controller.current = null;
    setPlaying(null);
  };

  useEffect(() => () => controller.current?.abort(), []);
  return { playing, play, stop };
}

export function QuestionAudioDemoRoute() {
  const [layout, setLayout] = useState<Layout>("inline");
  const [reveal, setReveal] = useState<Reveal>("always");
  const [speakersInTabOrder, setSpeakersInTabOrder] = useState(false);
  const [autoDelay, setAutoDelay] = useState<number | null>(null);
  const [showBar, setShowBar] = useState(true);
  const [answer, setAnswer] = useState<string | null>(null);
  const [changes, setChanges] = useState(0);
  const [events, setEvents] = useState<string[]>([]);
  const log = (entry: string) => setEvents(list => [entry, ...list].slice(0, 8));
  const player = useClipPlayer(log);
  const questionRegion = useRef<HTMLDivElement>(null);

  const playerRef = useRef(player);
  playerRef.current = player;

  // The current design starts a clip 2 s after focus; the proposal makes that an opt-in setting.
  const effectiveDelay = layout === "current" ? 2000 : autoDelay;

  const choose = (value: string) => {
    if (value === answer) return;
    setAnswer(value);
    setChanges(count => count + 1);
    log(`Answer changed to ${LETTERS[Number(value)]}`);
  };

  const toggle = (key: ClipKey) => {
    if (player.playing?.key === key) player.stop();
    else void player.play([key]);
  };
  const playAll = () => void player.play(["question", ...QUESTION.options.map((_, i) => optionKey(i))]);

  // Ctrl+5 question (BR-19, unchanged), Ctrl+1–4 an option without choosing it, Ctrl+Shift+5 question then every
  // option, Esc stops. Esc is only taken while something plays, so it still closes dialogs otherwise.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { playing, play, stop } = playerRef.current;
      if (event.key === "Escape" && playing) { event.preventDefault(); stop(); log("Stopped (Esc)"); return; }
      if (event.ctrlKey && !event.altKey && !event.metaKey && event.code === "Digit5") {
        event.preventDefault();
        if (event.shiftKey) void play(["question", ...QUESTION.options.map((_, i) => optionKey(i))]);
        else void play(["question"]);
        return;
      }
      if (layout === "inline" && event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
        const index = ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(event.code);
        if (index < 0) return;
        event.preventDefault();
        void play([optionKey(index)]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [layout]);

  // Auto-play after focus rests on the question or an option. Moving focus cancels the wait and stops the clip.
  useEffect(() => {
    if (effectiveDelay === null) return;
    const region = questionRegion.current;
    if (!region) return;
    let pending: ReturnType<typeof setTimeout> | undefined;
    const onFocus = (event: FocusEvent) => {
      clearTimeout(pending);
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (!target || target.closest("[data-speaker]")) return;
      const key = target.dataset.clip as ClipKey | undefined;
      if (playerRef.current.playing && playerRef.current.playing.key !== key) playerRef.current.stop();
      if (!key || playerRef.current.playing?.key === key) return;
      pending = setTimeout(() => void playerRef.current.play([key]), effectiveDelay);
    };
    region.addEventListener("focusin", onFocus);
    return () => { clearTimeout(pending); region.removeEventListener("focusin", onFocus); };
  }, [effectiveDelay]);

  const switchLayout = (next: Layout) => { player.stop(); setLayout(next); };

  return <div className="min-h-screen bg-background text-foreground">
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-dashed border-border bg-secondary px-6 py-3 text-sm">
      <strong>Question audio demo</strong>
      <label className="flex items-center gap-2">Layout
        <select value={layout} onChange={e => switchLayout(e.target.value as Layout)}>
          <option value="inline">Speakers beside content (proposed)</option>
          <option value="current">Buttons above question (current)</option>
        </select>
      </label>
      {layout === "inline" ? <>
        <label className="flex items-center gap-2">Speakers
          <select value={reveal} onChange={e => setReveal(e.target.value as Reveal)}>
            <option value="always">Always shown</option>
            <option value="hover">On hover or focus</option>
          </select>
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={speakersInTabOrder} onChange={e => setSpeakersInTabOrder(e.target.checked)} />
          Speakers in Tab order
        </label>
        <label className="flex items-center gap-2">Play on focus
          <select value={autoDelay ?? "off"} onChange={e => setAutoDelay(e.target.value === "off" ? null : Number(e.target.value))}>
            <option value="off">Off (default)</option>
            {DELAYS.map(ms => <option key={ms} value={ms}>After {ms / 1000} s</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={showBar} onChange={e => setShowBar(e.target.checked)} />
          Now-playing bar
        </label>
      </> : <span className="text-muted-foreground">Clips start 2 s after focus, as with a screen reader today.</span>}
      <span className="text-muted-foreground">The computer voice stands in for recorded clips.</span>
    </div>

    <div className="mx-auto grid max-w-6xl gap-8 px-6 py-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <main className="flex min-w-0 flex-col gap-6">
        {layout === "current" ? <CurrentButtons player={player} onToggle={toggle} /> : null}

        <div ref={questionRegion} className="flex flex-col gap-6">
          <p id="qa-position" className="text-base font-medium uppercase text-muted-foreground">Question 1 of 13.</p>
          <div className="flex items-start gap-3">
            <h1 id="qa-stem" aria-labelledby="qa-position qa-stem" tabIndex={-1} data-clip="question"
              className={cn("flex-1 text-lg font-medium leading-snug", player.playing?.key === "question" && "rounded outline-2 outline-offset-4 outline-player-accent")}>
              {QUESTION.stem}
            </h1>
            {layout === "inline" ? <Speaker clip="question" name="Listen to the question" player={player} onToggle={toggle}
              reveal="always" inTabOrder /> : null}
          </div>

          <fieldset className="min-w-0">
            <legend className="mb-3 text-base text-muted-foreground">Choose one option</legend>
            <RadioGroup aria-label="Choose one option" value={answer ?? ""} onValueChange={choose} className="flex flex-col gap-1">
              {QUESTION.options.map((text, index) => {
                const key = optionKey(index);
                const selected = answer === String(index);
                const speaking = player.playing?.key === key;
                return <div key={key} className={cn(
                  "group flex min-h-[54px] items-center rounded border transition-colors",
                  selected ? "border-player-selected-border bg-player-accent-soft" : "border-border bg-background hover:bg-muted/50",
                  speaking && "outline-2 outline-offset-2 outline-player-accent",
                )}>
                  <Label htmlFor={`qa-option-${index}`} variant="option"
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 self-stretch p-4">
                    <RadioGroupItem id={`qa-option-${index}`} value={String(index)} data-clip={key} className="sr-only" />
                    <span aria-hidden className={cn("flex size-[2em] shrink-0 items-center justify-center rounded text-sm font-semibold",
                      selected ? "bg-player-accent text-player-accent-foreground" : "bg-player-option-badge text-muted-foreground")}>
                      {LETTERS[index]}
                    </span>
                    <span className={cn("min-w-0 flex-1 text-base leading-snug", selected && "font-medium")}>{text}</span>
                  </Label>
                  {layout === "inline" ? <div className="pr-2">
                    <Speaker clip={key} name={`Listen to option ${LETTERS[index]}`} shortcut={`Ctrl+${index + 1}`}
                      player={player} onToggle={toggle} reveal={reveal} inTabOrder={speakersInTabOrder} />
                  </div> : null}
                </div>;
              })}
            </RadioGroup>
          </fieldset>

          {/* Below the options, beside a button that is always there, so showing it never moves what was clicked. */}
          {layout === "inline" ? <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="question-action" size="exam" onClick={playAll}>
              <Volume2 aria-hidden />Listen to question and all options
            </Button>
            {showBar ? <NowPlaying player={player} /> : null}
          </div> : null}
        </div>
      </main>

      <aside aria-label="Demo log" className="flex flex-col gap-4 text-sm">
        <section className="rounded border border-border p-4">
          <h2 className="mb-2 font-semibold">Keys</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
            <Key keys="Ctrl+5">Question</Key>
            {layout === "inline" ? <>
              <Key keys="Ctrl+1–4">Option A–D, without choosing it</Key>
              <Key keys="Ctrl+Shift+5">Question, then every option</Key>
            </> : null}
            <Key keys="Esc">Stop</Key>
          </dl>
        </section>
        <section className="rounded border border-border p-4">
          <h2 className="mb-2 font-semibold">What happened</h2>
          <p className="mb-2">Answer changed <strong className="tabular-nums">{changes}</strong> {changes === 1 ? "time" : "times"}</p>
          <Button type="button" variant="outline" size="sm" className="mb-3" onClick={() => { setAnswer(null); setChanges(0); setEvents([]); player.stop(); }}>
            Reset
          </Button>
          <ol className="flex flex-col gap-1 text-muted-foreground">
            {events.length ? events.map((entry, i) => <li key={`${i}-${entry}`}>{entry}</li>) : <li>Nothing yet</li>}
          </ol>
        </section>
      </aside>
    </div>
  </div>;
}

type Player = ReturnType<typeof useClipPlayer>;

function Speaker({ clip, name, shortcut, player, onToggle, reveal, inTabOrder }: {
  clip: ClipKey; name: string; shortcut?: string; player: Player; onToggle: (key: ClipKey) => void;
  reveal: Reveal; inTabOrder: boolean;
}) {
  const state = player.playing?.key === clip ? player.playing.state : null;
  return <Button type="button" variant="ghost" size="icon-lg" data-speaker
    tabIndex={inTabOrder ? undefined : -1}
    aria-label={state ? `Stop ${clipName(clip)}` : name}
    aria-keyshortcuts={shortcut}
    title={shortcut ? `${name} (${shortcut})` : name}
    onClick={() => onToggle(clip)}
    className={cn("text-muted-foreground hover:text-foreground",
      state && "bg-player-accent-soft text-player-accent-soft-foreground",
      reveal === "hover" && !state && "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100")}>
    {state === "loading" ? <Loader2 aria-hidden className="animate-spin motion-reduce:animate-none" />
      : state === "playing" ? <Square aria-hidden className="fill-current" /> : <Volume2 aria-hidden />}
  </Button>;
}

function NowPlaying({ player }: { player: Player }) {
  if (!player.playing) return null;
  return <div className="flex min-w-60 flex-1 items-center gap-3 rounded border border-player-accent bg-player-accent-soft px-4 py-2 text-player-accent-soft-foreground">
    <Volume2 aria-hidden className="size-5 shrink-0" />
    <span className="flex-1 text-base">
      {player.playing.state === "loading" ? "Loading" : "Playing"} {clipName(player.playing.key)}
    </span>
    <Button type="button" variant="outline" size="sm" onClick={player.stop}>
      <Square aria-hidden className="fill-current" />Stop <Kbd>Esc</Kbd>
    </Button>
  </div>;
}

/** Today's controls: one button per clip in a row above the question. */
function CurrentButtons({ player, onToggle }: { player: Player; onToggle: (key: ClipKey) => void }) {
  const label = (key: ClipKey, idle: string) => player.playing?.key !== key ? idle
    : player.playing.state === "loading" ? "Loading audio…" : "Stop audio";
  return <div role="group" aria-label="Question audio" className="flex flex-wrap gap-2">
    <Button type="button" variant="outline" onClick={() => onToggle("question")}>
      {label("question", "Play question audio (Ctrl+5)")}
    </Button>
    {QUESTION.options.map((_, index) => <Button key={index} type="button" variant="outline" onClick={() => onToggle(optionKey(index))}>
      {label(optionKey(index), `Play option ${LETTERS[index]}`)}
    </Button>)}
  </div>;
}

function Key({ keys, children }: { keys: string; children: ReactNode }) {
  return <>
    <dt><Kbd>{keys}</Kbd></dt>
    <dd>{children}</dd>
  </>;
}
