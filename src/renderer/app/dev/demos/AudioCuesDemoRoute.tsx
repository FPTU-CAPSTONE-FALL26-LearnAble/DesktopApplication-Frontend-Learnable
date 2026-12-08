import { useEffect, useRef, useState } from "react";
import { Button, Switch } from "@/shared/ui/primitives";
import { Slider } from "@/shared/ui/primitives/slider";
import { cues, type CueName, type Timbre } from "@/lib/audio/cues";

interface CueRow {
  readonly name: CueName;
  readonly label: string;
  readonly when: string;
  /** What the screen reader would say at the same moment, for "Speak along". */
  readonly speech: string;
}

const GROUPS: readonly { title: string; rows: readonly CueRow[] }[] = [
  {
    title: "Answer actions",
    rows: [
      { name: "select", label: "Select", when: "An answer option is chosen", speech: "B selected" },
      { name: "deselect", label: "Deselect", when: "A multiple-answer option is unticked", speech: "B not selected" },
      { name: "next", label: "Next question", when: "Moving to the next question", speech: "Question 4 of 20" },
      { name: "previous", label: "Previous question", when: "Moving to the previous question", speech: "Question 2 of 20" },
      { name: "flag", label: "Flag", when: "A question is flagged for review", speech: "Question 3 flagged" },
      { name: "unflag", label: "Unflag", when: "The flag is removed", speech: "Flag removed" },
    ],
  },
  {
    title: "Save and errors",
    rows: [
      { name: "saved", label: "Saved", when: "The answer is saved", speech: "Đã lưu" },
      { name: "error", label: "Error", when: "Saving fails, or the connection drops", speech: "Mất kết nối" },
      { name: "online", label: "Back online", when: "The connection comes back", speech: "Back online, answers synced" },
    ],
  },
  {
    title: "Warnings",
    rows: [
      { name: "warning", label: "Warning", when: "Time running low, camera lost, gestures unavailable", speech: "5 minutes remaining" },
    ],
  },
  {
    title: "Gestures and submit",
    rows: [
      { name: "gesture", label: "Gesture recognized", when: "A hand gesture is understood", speech: "Thumbs up, next question" },
      { name: "submitted", label: "Submitted", when: "The exam is submitted", speech: "Exam submitted" },
    ],
  },
];

const LOADS = [
  { label: "Quick load (0.5 s)", ms: 500, fails: false, note: "No sound: under 0.8 s" },
  { label: "Slow load (4 s)", ms: 4000, fails: false, note: "Ticks, then ready" },
  { label: "Long load (9 s)", ms: 9000, fails: false, note: "Tick every 2 s, then ready" },
  { label: "Load that fails (3 s)", ms: 3000, fails: true, note: "Ticks, then the error tone" },
] as const;

const HOLD_MS = 5000;

function say(text: string) {
  const synth = window.speechSynthesis;
  if (!synth) return;
  synth.cancel();
  const spoken = new SpeechSynthesisUtterance(text);
  spoken.lang = /[ạảãđơưữ]/i.test(text) ? "vi-VN" : "en-US";
  synth.speak(spoken);
}

/**
 * Demo — every action tone, to choose and tune them before they are wired into the exam. The toolbar changes the
 * volume and sound for all tones; "Speak along" also says what the screen reader would say, to hear them together.
 */
export function AudioCuesDemoRoute() {
  const [enabled, setEnabled] = useState(cues.options().enabled);
  const [volume, setVolume] = useState(Math.round(cues.options().volume * 100));
  const [timbre, setTimbre] = useState<Timbre>(cues.options().timbre);
  const [speakAlong, setSpeakAlong] = useState(false);
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>([]);
  const [output, setOutput] = useState("default");
  const [loadStatus, setLoadStatus] = useState("");
  const [holdStatus, setHoldStatus] = useState("");
  const loadTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const loadDone = useRef<((outcome?: "ready" | "error" | "silent") => void) | null>(null);
  const hold = useRef<{ stop: () => void; timer: ReturnType<typeof setTimeout> } | null>(null);

  useEffect(() => cues.configure({ enabled, volume: volume / 100, timbre }), [enabled, volume, timbre]);

  useEffect(() => {
    void navigator.mediaDevices?.enumerateDevices().then(all => setOutputs(all.filter(d => d.kind === "audiooutput")));
    return () => {
      clearTimeout(loadTimer.current);
      loadDone.current?.("silent");
      if (hold.current) {
        clearTimeout(hold.current.timer);
        hold.current.stop();
      }
    };
  }, []);

  const playRow = (row: CueRow) => {
    cues.play(row.name);
    if (speakAlong) say(row.speech);
  };

  const startLoad = (ms: number, fails: boolean, label: string) => {
    clearTimeout(loadTimer.current);
    loadDone.current?.("silent");
    setLoadStatus(`${label}: loading…`);
    const done = cues.startLoading();
    loadDone.current = done;
    loadTimer.current = setTimeout(() => {
      done(fails ? "error" : "ready");
      loadDone.current = null;
      setLoadStatus(`${label}: ${fails ? "failed" : "done"}`);
    }, ms);
  };

  const holdStart = () => {
    if (hold.current) return;
    setHoldStatus("Holding… keep holding for 5 seconds");
    const stop = cues.startHold(HOLD_MS);
    const timer = setTimeout(() => {
      hold.current = null;
      cues.play("submitted");
      if (speakAlong) say("Exam submitted");
      setHoldStatus("Held 5 seconds: submitted");
    }, HOLD_MS);
    hold.current = { stop, timer };
  };

  const holdEnd = () => {
    if (!hold.current) return;
    clearTimeout(hold.current.timer);
    hold.current.stop();
    hold.current = null;
    setHoldStatus("Let go early: not submitted");
  };

  const chooseOutput = (deviceId: string) => {
    setOutput(deviceId);
    void cues.setOutputDevice(deviceId);
  };

  return <>
    <div className="flex flex-wrap items-center gap-6 border-b border-dashed border-border bg-secondary px-6 py-3 text-sm">
      <strong>Demo</strong>
      <label className="flex items-center gap-2">
        <Switch checked={enabled} onCheckedChange={setEnabled} />Action sounds
      </label>
      <div className="flex w-56 items-center gap-3">
        <span id="cue-volume">Volume</span>
        <Slider aria-labelledby="cue-volume" aria-valuetext={`${volume}%`} min={0} max={100} step={5}
          value={[volume]} onValueChange={([v]) => setVolume(v ?? 0)} />
        <span className="w-10 tabular-nums">{volume}%</span>
      </div>
      <label className="flex items-center gap-2">Sound
        <select value={timbre} onChange={e => setTimbre(e.target.value as Timbre)}>
          <option value="soft">Soft (sine)</option>
          <option value="bright">Bright (triangle)</option>
          <option value="square">Retro (square)</option>
        </select>
      </label>
      <label className="flex items-center gap-2">
        <Switch checked={speakAlong} onCheckedChange={setSpeakAlong} />Speak along
      </label>
      <label className="flex items-center gap-2">Speaker
        <select value={output} onChange={e => chooseOutput(e.target.value)}>
          <option value="default">System default</option>
          {outputs.filter(d => d.deviceId !== "default" && d.deviceId !== "").map((d, i) =>
            <option key={d.deviceId} value={d.deviceId}>{d.label || `Speaker ${i + 1}`}</option>)}
        </select>
      </label>
    </div>

    <main className="mx-auto flex max-w-4xl flex-col gap-8 px-6 py-8">
      <header>
        <h1 className="text-2xl font-semibold">Action sounds</h1>
        <p className="text-muted-foreground">
          Short tones that play with each spoken confirmation. Nothing here is wired into the exam yet.
        </p>
      </header>

      {GROUPS.map(group => (
        <section key={group.title} aria-labelledby={`cue-${group.title}`} className="flex flex-col gap-3">
          <h2 id={`cue-${group.title}`} className="text-lg font-semibold">{group.title}</h2>
          <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
            {group.rows.map(row => (
              <li key={row.name} className="flex items-center gap-4 px-4 py-3">
                <Button variant="outline" className="w-44 justify-start" onClick={() => playRow(row)}>{row.label}</Button>
                <span className="flex-1">{row.when}</span>
                <span className="text-muted-foreground">“{row.speech}”</span>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section aria-labelledby="cue-hold" className="flex flex-col gap-3">
        <h2 id="cue-hold" className="text-lg font-semibold">Hold to submit</h2>
        <p>Press and hold the button (mouse, Space or Enter) like the fist held for 5 seconds. Let go early to cancel.</p>
        <div className="flex items-center gap-4">
          <Button variant="outline"
            onPointerDown={holdStart} onPointerUp={holdEnd} onPointerLeave={holdEnd}
            onKeyDown={e => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); holdStart(); } }}
            onKeyUp={e => { if (e.key === " " || e.key === "Enter") holdEnd(); }}>
            Hold to submit
          </Button>
          <span role="status">{holdStatus}</span>
        </div>
      </section>

      <section aria-labelledby="cue-loading" className="flex flex-col gap-3">
        <h2 id="cue-loading" className="text-lg font-semibold">Loading</h2>
        <p>Silent for the first 0.8 s, then a soft tick every 2 s, then a “ready” tone if it ticked.</p>
        <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
          {LOADS.map(load => (
            <li key={load.label} className="flex items-center gap-4 px-4 py-3">
              <Button variant="outline" className="w-56 justify-start" onClick={() => startLoad(load.ms, load.fails, load.label)}>
                {load.label}
              </Button>
              <span className="text-muted-foreground">{load.note}</span>
            </li>
          ))}
        </ul>
        <p role="status">{loadStatus}</p>
      </section>
    </main>
  </>;
}
