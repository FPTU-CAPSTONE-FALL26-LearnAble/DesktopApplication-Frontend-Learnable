import { useContext, useId, type ReactNode } from "react";
import { Check, Clock, Info, LoaderCircle, Mic, TriangleAlert, Volume2 } from "lucide-react";
import {
  Button,
  Kbd,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/primitives";
import { Field, FieldLabel } from "@/shared/ui/primitives/field";
import { cn } from "@/shared/ui/cn";
import { deviceCheck as t } from "@/strings";
import type { DeviceInfo } from "../machine/types";
import type { DeviceCheckApi } from "../hooks/useDeviceCheck";
import { CameraPreview } from "./CameraPreview";
import { EmbeddedContext } from "./CardParts";

const LEVEL_BARS = 24;

type Tone = "busy" | "ok" | "problem" | "waiting" | "listening" | "question";

/** The label of the one main action (Ctrl+Enter): what the check needs next. */
export function primaryLabel(dc: DeviceCheckApi): string {
  switch (dc.blocker) {
    case "camera-checking":
      return t.ui.actions.checking;
    case "camera-failed":
      return t.ui.actions.retryCamera;
    case "no-output":
      return t.ui.actions.rescanOutputs;
    case "sound-not-played":
      return t.ui.actions.playSound;
    default:
      return t.ui.actions.heard;
  }
}

/**
 * FR-37 · SCR-21 on one screen: the camera, microphone and speakers side by side with the live camera picture. Each
 * device has a heading, its status in words (icon and colour only repeat it), the device in use (a list when there is
 * more than one) and, when something is wrong, what to do about it right there. The status words are not live
 * regions: the hook says each change once through the shared announcer.
 */
export function DeviceCheckScreen({ dc, title, note }: { dc: DeviceCheckApi; title: string; note?: ReactNode }) {
  const { camera, mic, speaker } = dc.state;
  const embedded = useContext(EmbeddedContext);
  const notices = t.gestureNotices(dc.gestures);
  const output = speaker.devices[speaker.index];

  return (
    <>
      <div className="flex flex-col items-center gap-2.5 text-center">
        <h1 className="m-0 text-3xl/snug font-semibold outline-none">{title}</h1>
        <p className="m-0 max-w-prose text-base text-muted-foreground">{t.ui.lead}</p>
        {note ? <p className="m-0 max-w-prose text-base text-muted-foreground">{note}</p> : null}
      </div>
      {/*
        Camera on the left (its live picture above its card), microphone and speakers on the right: two columns of
        similar height, so the screen fits a 1080p-class window without scrolling. One column below lg.
      */}
      <section
        aria-label={t.ui.devicesLabel}
        className="mt-4 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start gap-x-8 gap-y-4 max-lg:grid-cols-1"
      >
        <div className="flex min-w-0 flex-col gap-4">
          <CameraPreview stream={dc.previewStream} />
          <DeviceRow
            label={t.ui.camera.label}
            {...cameraStatus(camera.status)}
            devices={camera.devices}
            index={camera.index}
            onSelect={dc.selectCamera}
            disabled={camera.status === "checking"}
          >
            {camera.status === "checking" ? <p className="m-0">{t.ui.camera.checking}</p> : null}
            {camera.status === "ok" ? (
              <>
                <p className="m-0">{t.ui.camera.ok}</p>
                {notices.length ? (
                  <ul aria-label={t.ui.camera.gestureSettings} className="m-0 flex list-none flex-col gap-2 p-0">
                    {notices.map((notice) => (
                      <li key={notice} className="flex gap-3">
                        <Info aria-hidden className="mt-[0.2em] size-[1.1em] shrink-0" />
                        {notice}
                      </li>
                    ))}
                  </ul>
                ) : null}
                <p className="m-0">
                  <span className="font-semibold">{t.ui.camera.input}</span>{" "}
                  {camera.gestureAvailable
                    ? t.ui.camera.inputGesture
                    : dc.gestures?.settings.enabled === false && dc.gestures.ignored.length === 0
                      ? t.ui.camera.inputGesturesOff
                      : t.ui.camera.inputKeyboard}
                </p>
              </>
            ) : null}
            {camera.status === "failed" && camera.reason ? (
              <>
                <p className="m-0 font-semibold">{t.ui.camera.problem(camera.reason, camera.attempts)}</p>
                <p className="m-0">{t.ui.camera.fix}</p>
                {/* "Try camera again" is the main action (Ctrl+Enter) while the camera has a problem. */}
                <div className="flex flex-wrap gap-3">
                  <Button variant="outline" size="lg" onClick={dc.skipCamera}>{t.ui.camera.continueWithout}</Button>
                </div>
              </>
            ) : null}
            {camera.status === "skipped" ? <p className="m-0">{t.ui.camera.skipped}</p> : null}
          </DeviceRow>
        </div>

        <div className="flex min-w-0 flex-col gap-4">

          {mic.status === "unchecked" ? null : (
            <DeviceRow
              label={t.ui.mic.label}
              {...micStatus(mic.status)}
              devices={mic.devices}
              index={mic.index}
              onSelect={dc.selectMic}
            >
              <p className="m-0">{t.ui.mic[mic.status]}</p>
              {dc.level !== null ? <LevelMeter level={dc.level} /> : null}
            </DeviceRow>
          )}

          <DeviceRow
            label={t.ui.speaker.label}
            {...speakerStatus(speaker.status)}
            devices={speaker.devices}
            index={speaker.index}
            onSelect={dc.selectOutput}
          >
            {speaker.status === "asking" && output ? (
              <>
                <p className="m-0 font-semibold">{t.ui.speaker.question(output.label)}</p>
                {speaker.tried.length >= speaker.devices.length ? <p className="m-0">{t.ui.speaker.allTried}</p> : null}
                <div className="flex flex-wrap gap-3">
                  <Button variant="outline" size="lg" onClick={dc.replay} aria-keyshortcuts="Control+3">
                    {t.ui.speaker.playAgain}
                    <Kbd size="exam" aria-hidden>Ctrl + 3</Kbd>
                  </Button>
                  {/* In TD-04 the footer holds it beside "Yes, I hear it", once that answer can finish the check. */}
                  {embedded && dc.blocker === null ? null : <NotHeardButton dc={dc} />}
                </div>
              </>
            ) : (
              <p className="m-0">{speaker.status === "none" ? t.ui.speaker.none : t.ui.speaker.waiting}</p>
            )}
          </DeviceRow>
        </div>
      </section>
    </>
  );
}

/** "No, I don't hear it" (Ctrl+2): the next output plays the sound. */
export function NotHeardButton({ dc, className }: { dc: DeviceCheckApi; className?: string }) {
  return (
    <Button variant="outline" size="lg" onClick={dc.notHeard} aria-keyshortcuts="Control+2" className={className}>
      {t.ui.speaker.notHeard}
      <Kbd size="exam" aria-hidden>Ctrl + 2</Kbd>
    </Button>
  );
}

/** One device: heading and status, the device in use, then the details for its status. */
function DeviceRow({
  label,
  status,
  tone,
  devices,
  index,
  onSelect,
  disabled,
  children,
}: {
  label: string;
  status: string;
  tone: Tone;
  devices: DeviceInfo[];
  index: number;
  onSelect: (index: number) => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  const headingId = useId();
  const selectId = useId();
  const current = devices[index];
  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "flex flex-col gap-3 rounded-lg border bg-card p-5 text-base",
        tone === "problem" ? "border-warning-foreground" : "border-border",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id={headingId} className="m-0 text-xl/snug font-semibold">{label}</h2>
        <p data-readable className={cn("m-0 flex items-center gap-2 font-semibold", toneText[tone])}>
          <StatusIcon tone={tone} />
          {status}
        </p>
      </div>
      {devices.length > 1 ? (
        <Field className="gap-1.5">
          <FieldLabel htmlFor={selectId} size="exam">{label}</FieldLabel>
          <Select value={String(index)} onValueChange={(value) => onSelect(Number(value))} disabled={disabled}>
            <SelectTrigger id={selectId} size="exam" className="w-full max-w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>{label}</SelectLabel>
                {devices.map((device, i) => (
                  <SelectItem key={device.deviceId} value={String(i)}>{device.label}</SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      ) : current ? (
        <p className="m-0 text-muted-foreground">{current.label}</p>
      ) : null}
      {children}
    </section>
  );
}

const toneText: Record<Tone, string> = {
  busy: "text-foreground",
  ok: "text-success-foreground",
  problem: "text-warning-foreground",
  waiting: "text-muted-foreground",
  listening: "text-foreground",
  question: "text-foreground",
};

function StatusIcon({ tone }: { tone: Tone }) {
  const size = "size-[1.25em] shrink-0";
  switch (tone) {
    case "busy":
      return <LoaderCircle aria-hidden className={cn(size, "motion-safe:animate-spin")} />;
    case "ok":
      return (
        <span aria-hidden className="flex size-[1.4em] shrink-0 items-center justify-center rounded-full bg-success">
          <Check className="size-[0.85em]" strokeWidth={3} />
        </span>
      );
    case "problem":
      return <TriangleAlert aria-hidden className={size} />;
    case "listening":
      return <Mic aria-hidden className={size} />;
    case "question":
      return <Volume2 aria-hidden className={size} />;
    default:
      return <Clock aria-hidden className={size} />;
  }
}

/** Bars rising with the microphone level. Decorative: the words above say whether a voice was heard. */
function LevelMeter({ level }: { level: number }) {
  const lit = Math.round(level * LEVEL_BARS);
  return (
    <div aria-hidden className="flex h-10 items-end gap-1">
      {Array.from({ length: LEVEL_BARS }, (_, index) => (
        <span
          key={index}
          className={cn("flex-1 rounded-sm", index < lit ? "bg-primary" : "bg-muted")}
          style={{ height: `${25 + ((index * 37) % 75)}%` }}
        />
      ))}
    </div>
  );
}

const s = t.ui.status;

function cameraStatus(status: DeviceCheckApi["state"]["camera"]["status"]): { status: string; tone: Tone } {
  if (status === "checking") return { status: s.checking, tone: "busy" };
  if (status === "ok") return { status: s.working, tone: "ok" };
  if (status === "skipped") return { status: s.skipped, tone: "waiting" };
  return { status: s.problem, tone: "problem" };
}

function micStatus(status: DeviceCheckApi["state"]["mic"]["status"]): { status: string; tone: Tone } {
  if (status === "listening") return { status: s.listening, tone: "listening" };
  if (status === "ok") return { status: s.working, tone: "ok" };
  if (status === "quiet") return { status: s.notHeard, tone: "problem" };
  if (status === "none") return { status: s.notFound, tone: "problem" };
  return { status: s.waiting, tone: "waiting" };
}

function speakerStatus(status: DeviceCheckApi["state"]["speaker"]["status"]): { status: string; tone: Tone } {
  if (status === "asking") return { status: s.question, tone: "question" };
  if (status === "none") return { status: s.notFound, tone: "problem" };
  return { status: s.waiting, tone: "waiting" };
}
