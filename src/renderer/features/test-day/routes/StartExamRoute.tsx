import { useEffect, useRef } from "react";
import {
  CircleAlert,
  CircleCheck,
  Lock,
  LoaderCircle,
  Timer,
  TriangleAlert,
} from "lucide-react";
import { announce } from "@/shared/a11y/announcer";
import { Kbd } from "@/shared/ui/primitives/kbd";
import { cn } from "@/shared/ui/cn";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter } from "../components/TestDayFooter";
import {
  StatusBanner,
  type StatusBannerTone,
} from "../components/StatusBanner";
import {
  useTestDayCamera,
  useTestDayIdentity,
  useTestDayScreen,
} from "../hooks/useTestDayScreen";
import { useServerNow } from "../hooks/useServerNow";
import { useTestDayState } from "../store/testDayStore";
import { testDayController } from "../runtime";
import { formatCountdown, formatTime } from "../format";
import { testDay } from "../strings";

const t = testDay.start;
const MIN = 60_000;
/** Mốc đọc đếm ngược (spec TD-05): chỉ 5 phút và 1 phút, không đọc từng giây. */
const SPOKEN_MINUTES = [5, 1] as const;

/**
 * TD-05 Start exam — một màn hai pha: chờ mở đề (MSG29 + đếm ngược) → đề mở
 * (MSG30, hoặc MSG31 khi còn ít thời gian hơn thời lượng bài). Đề mở tự động lúc
 * bắt đầu ca (sự kiện EXAM_OPENED); timer bài thi chỉ chạy khi bấm Start exam.
 * Khi đề mở, focus KHÔNG nhảy: SV nghe MSG30 rồi Tab / Ctrl+Enter.
 */
export function StartExamRoute() {
  const { step, context } = useTestDayState((s) => s);
  const identity = useTestDayIdentity();
  const camera = useTestDayCamera();
  const now = useServerNow();
  const e = context.enrollment;

  const shiftStart = e ? Date.parse(e.shiftStart) : now;
  const shiftEnd = e ? Date.parse(e.shiftEnd) : now;
  const duration = e?.durationMinutes ?? 0;
  const opensInMs = shiftStart - now;
  const minutesLeftInShift = Math.max(0, Math.floor((shiftEnd - now) / MIN));
  const waiting = step === "waitOpen";
  // "Muộn" (MSG31) khi đã mất hơn 1 phút so với thời lượng bài — vài giây trễ
  // sau lúc mở đề không đáng một cảnh báo.
  const late = !waiting && shiftEnd - now < duration * MIN - MIN;
  const examLabel = e ? `${e.examName} · ${e.subjectCode}` : "";

  let tone: StatusBannerTone = waiting ? "info" : late ? "warning" : "success";
  let message = waiting
    ? t.msg29(formatTime(shiftStart))
    : late
      ? t.msg31(formatTime(shiftEnd), minutesLeftInShift)
      : t.msg30;
  if (context.error === "start") {
    tone = "danger";
    message = `${testDay.common.errorPrefix} ${t.errStart}`;
  } else if (context.error === "notStartable" && step !== "ready") {
    tone = "warning";
    message = t.errNotStartable;
  }

  const title = waiting ? t.titleWaiting : t.titleReady;

  // MSG31 trên màn đếm theo phút; lời đọc giữ số phút lúc vừa thành "muộn" để
  // không đọc lại mỗi phút (Ctrl+5 vẫn đọc số mới nhất).
  const lateMinutesAtStart = useRef<number | null>(null);
  if (late && lateMinutesAtStart.current === null)
    lateMinutesAtStart.current = minutesLeftInShift;
  if (!late) lateMinutesAtStart.current = null;
  const spoken =
    late && tone === "warning" && lateMinutesAtStart.current !== null
      ? t.msg31(formatTime(shiftEnd), lateMinutesAtStart.current)
      : message;

  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: `${title}. ${spoken}`,
    status: spoken,
    repeat: `${title}. ${message}`,
    urgent: context.error === "start",
  });

  useOpeningCountdownSpeech(waiting ? opensInMs : null);

  const input =
    context.deviceResult?.cameraOk && context.deviceResult.gestureAvailable
      ? t.inputGestures
      : t.inputKeyboard;

  return (
    <TestDayShell
      step="start"
      identity={identity}
      camera={camera}
      footer={
        <TestDayFooter
          action={
            step === "ready"
              ? {
                  label: t.action,
                  onPress: () => void testDayController.start(),
                }
              : {
                  label: step === "starting" ? t.starting : t.action,
                  onPress: () => {},
                  disabled: true,
                  disabledIcon:
                    step === "starting" ? (
                      <LoaderCircle
                        aria-hidden
                        className="size-[1.25em] motion-safe:animate-spin"
                      />
                    ) : (
                      <Lock aria-hidden className="size-[1.25em]" />
                    ),
                }
          }
        />
      }
    >
      <h1 className="m-0 text-3xl/snug font-semibold outline-none">{title}</h1>
      <p className="m-0 max-w-225 text-base">
        {waiting ? t.lead(examLabel) : t.leadReady(examLabel)}
      </p>

      <StatusBanner
        tone={tone}
        icon={
          tone === "danger" ? (
            <CircleAlert className="text-destructive" />
          ) : tone === "warning" ? (
            <TriangleAlert />
          ) : tone === "success" ? (
            <CircleCheck />
          ) : (
            <Timer />
          )
        }
      >
        {message}
      </StatusBanner>

      <dl className="m-0 grid max-w-[62.5em] grid-cols-[repeat(auto-fit,minmax(12.5em,1fr))] gap-[0.75em] text-base">
        {waiting ? (
          <Tile
            dark
            label={t.opensIn}
            value={formatCountdown(opensInMs)}
            mono
          />
        ) : late ? (
          <Tile
            tone="warning"
            label={t.timeYouHave}
            value={testDay.common.minutes(minutesLeftInShift)}
            sub={t.timeOf(duration, formatTime(shiftEnd))}
          />
        ) : (
          <Tile
            tone="success"
            label={t.examOpen}
            value={t.open}
            sub={t.shiftEnds(formatTime(shiftEnd))}
          />
        )}
        <Tile
          label={testDay.common.duration}
          value={testDay.common.minutes(duration)}
        />
        <Tile label={t.input} value={input} />
      </dl>

      <section
        aria-labelledby="keys-title"
        className="flex max-w-[62.5em] flex-col gap-[0.75em] text-base"
      >
        <h2 id="keys-title" className="m-0 text-xl font-semibold">
          {t.keysTitle}
        </h2>
        <ul className="m-0 flex list-none flex-wrap gap-x-[1.75em] gap-y-[0.75em] p-0 text-base">
          {t.keys.map((k) => (
            <li key={k.keys} className="flex items-center gap-[0.5em]">
              <Kbd
                size="exam"
                className="bg-background text-foreground ring-1 ring-foreground/40"
              >
                {k.keys}
              </Kbd>
              {k.label}
            </li>
          ))}
        </ul>
      </section>
    </TestDayShell>
  );
}

function Tile({
  label,
  value,
  sub,
  mono,
  dark,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  mono?: boolean;
  dark?: boolean;
  tone?: "success" | "warning";
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-[0.25em] rounded-lg px-[1.125em] py-[1em] text-base",
        dark && "bg-foreground text-background",
        tone === "success" && "bg-success text-success-foreground",
        tone === "warning" && "bg-warning text-warning-foreground",
        !dark && !tone && "border border-foreground/40",
      )}
    >
      <dt
        className={cn(
          "text-base font-semibold",
          !dark && !tone && "text-muted-foreground",
        )}
      >
        {label}
      </dt>
      <dd
        className={cn(
          "m-0 text-xl font-semibold",
          mono && "font-mono text-2xl tabular-nums",
        )}
      >
        {value}
      </dd>
      {sub ? <dd className="m-0 text-base">{sub}</dd> : null}
    </div>
  );
}

/** Đọc "The exam opens in 5 minutes / 1 minute." đúng lúc vượt mốc. */
function useOpeningCountdownSpeech(opensInMs: number | null) {
  const prev = useRef<number | null>(null);
  useEffect(() => {
    if (opensInMs === null) {
      prev.current = null;
      return;
    }
    const before = prev.current;
    prev.current = opensInMs;
    if (before === null) return;
    for (const minutes of SPOKEN_MINUTES) {
      const mark = minutes * MIN;
      if (before > mark && opensInMs <= mark) announce(t.minutesLeft(minutes));
    }
  }, [opensInMs]);
}
