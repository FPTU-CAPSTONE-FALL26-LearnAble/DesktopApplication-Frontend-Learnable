import { Button } from "@/shared/ui/primitives/button";
import { Field, FieldContent, FieldDescription, FieldLabel, FieldLegend, FieldSet, FieldTitle } from "@/shared/ui/primitives/field";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/primitives/radio-group";
import { useEffect, useRef, useState } from "react";
import { announce } from "@/shared/a11y/announcer";
import { CalendarDays, CircleAlert, Info } from "lucide-react";
import { examChoiceId, type ExamChoice } from "@shared/domain/enrollment";
import { isBlockedEntry, permitsWaiting, type EntryStatus } from "@shared/domain/entry-status";
import { serverClock } from "@/lib/time/serverClock";
import { usePreferencesNotice } from "@/features/a11y-profile";
import { cn } from "@/shared/ui/cn";
import { TestDayShell, useEntryStatusFailed } from "../components/TestDayShell";
import { TestDayFooter } from "../components/TestDayFooter";
import { StatusBanner } from "../components/StatusBanner";
import { ExamDetails } from "../components/ExamDetails";
import {
  useTestDayIdentity,
  useTestDayScreen,
} from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";
import { signOutAll, testDayController } from "../runtime";
import { formatDate, formatTime, known, orEmpty } from "../format";
import { testDay } from "@/strings";

const t = testDay.confirm;
const c = testDay.common;

/**
 * `/me/exam-schedules` sends exam name, times, room and seat only: no subject code, subject name or duration.
 * The card shows what the backend gave; the subject code sits above the title when there is one.
 */
function detailsOf(e: ExamChoice) {
  return {
    code: orEmpty(e.subjectCode),
    title: t.examTitle(e.examName, orEmpty(e.subjectName)),
    meta: t.when(
      c.today(formatDate(e.shiftStart)),
      formatTime(e.shiftStart),
      formatTime(e.shiftEnd),
      e.durationMinutes,
    ),
    items: [
      { label: c.room, value: known(e.room) ? e.room : c.notAssigned, mono: known(e.room) },
      { label: c.seat, value: known(e.seat) ? e.seat : c.notAssigned, mono: known(e.seat) },
    ],
  };
}

/**
 * The first screen after sign-in says when the player starts from its defaults instead of the student's preferences:
 * `speak` adds it to the entry speech and `banner` shows it.
 */
function usePreferencesDefaultsNotice() {
  const usingDefaults = usePreferencesNotice((s) => s.usingDefaults);
  const synced = usePreferencesNotice((s) => s.synced);
  const text = usingDefaults ? c.preferencesDefaults : synced ? c.preferencesSynced : null;
  return {
    speak: (entry: string) => (text ? `${entry} ${text}` : entry),
    banner: text ? <StatusBanner tone="info" icon={<Info />}>{text}</StatusBanner> : null,
  };
}

/** Without this, an absent or unrecognised choice would read "available now". */
function availabilityLabel(status?: EntryStatus) {
  if (!status) return t.availableNow;
  if (status.state === "Absent") return t.absent;
  if (isBlockedEntry(status)) return t.blocked;
  switch (status.state) {
    case "NotCheckedIn": return t.waitingCheckIn;
    case "WaitingForOpen": return permitsWaiting(status) ? t.waitingOpen : t.waitingCheckIn;
    case "InProgress": return t.resume;
    default: return t.availableNow;
  }
}

/**
 * The availability banner is for exceptions only. An exam that is simply available needs no banner (or speech):
 * the card and the Confirm action already say so.
 */
function availabilityNotice(status?: EntryStatus): { text: string; warn: boolean } | null {
  const text = availabilityLabel(status);
  if (text === t.availableNow) return null;
  return { text, warn: status ? status.state === "Absent" || isBlockedEntry(status) : false };
}

function speakOne(e: ExamChoice) {
  return t.speakOne(
    orEmpty(e.subjectCode),
    e.examName,
    formatTime(e.shiftStart),
    formatTime(e.shiftEnd),
    e.room,
    e.seat,
  );
}

/**
 * TD-02 Confirm exam. Một ca (thường gặp) → thẻ để xác nhận; nhiều ca → radio
 * (phím mũi tên) + chi tiết ca đang chọn; không ca nào → ca kế tiếp + Log out.
 * Chỉ hiện thông tin ca, không bao giờ nội dung đề (BR-01).
 */
export function ConfirmExamRoute() {
  const { step, context } = useTestDayState((s) => s);
  const identity = useTestDayIdentity();

  if (step === "noExam")
    return <NoExamView identity={identity} enrollments={context.enrollments} />;

  const available = context.enrollments.filter((e) =>
    context.availableIds.includes(examChoiceId(e)),
  );
  return (
    <ChooseView
      identity={identity}
      availabilityStatuses={context.availabilityStatuses}
      incomplete={context.error === "availability"}
      available={available}
      confirming={step === "loading" || Boolean(context.confirmingId)}
      loadFailed={(step === "loading" && context.error === "load") || (context.error === "availability" && available.length === 0)}
      entryUnavailable={context.error === "entryUnavailable"}
    />
  );
}

function ChooseView({
  identity,
  available,
  confirming,
  loadFailed,
  entryUnavailable,
  availabilityStatuses,
  incomplete,
}: {
  identity: ReturnType<typeof useTestDayIdentity>;
  available: ExamChoice[];
  confirming: boolean;
  loadFailed: boolean;
  entryUnavailable: boolean;
  availabilityStatuses?: Record<string, EntryStatus>;
  incomplete: boolean;
}) {
  const several = available.length > 1;
  const focusedChoice = useRef<string | null>(null);
  const retryFocused = useRef(false);
  const choicesRef = useRef<HTMLFieldSetElement>(null);
  const [selectedId, setSelectedId] = useState(
    available[0] ? examChoiceId(available[0]) : "",
  );
  const selected =
    available.find((e) => examChoiceId(e) === selectedId) ?? available[0];
  // Results can arrive after mount. Pin the displayed default before a later refetch.
  useEffect(() => {
    if (selected && examChoiceId(selected) !== selectedId) setSelectedId(examChoiceId(selected));
  }, [selected, selectedId]);
  useEffect(() => {
    if ((focusedChoice.current && (!several || !available.some(e => examChoiceId(e) === focusedChoice.current)))
      || (retryFocused.current && (!incomplete || loadFailed))) {
      const target = choicesRef.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')
        ?? document.querySelector<HTMLElement>('[data-confirm-exam]');
      target?.focus();
      focusedChoice.current = null;
      retryFocused.current = false;
    }
  }, [available, several, incomplete, loadFailed]);

  const status = entryUnavailable ? c.entryUnavailable : loadFailed
    ? t.availabilityError
    : confirming
      ? c.loading
      : incomplete
        ? t.availabilityIncomplete
        : several
          ? t.statusSeveral
          : t.statusOne;

  const choiceSpeech = several ? t.speakSeveral : selected ? speakOne(selected) : "";
  const preferencesNotice = usePreferencesDefaultsNotice();
  const selectedNotice = selected ? availabilityNotice(availabilityStatuses?.[examChoiceId(selected)]) : null;
  // A failed entry-status check is spoken by the shell's alert alone; this screen does not announce it again.
  const shellSpeaksFailure = useEntryStatusFailed();
  const entrySpeech = preferencesNotice.speak(loadFailed ? status : `${choiceSpeech} ${incomplete ? status : selected ? (selectedNotice?.warn ? selectedNotice.text : "") : status}`.trim());

  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: entrySpeech,
    status,
    repeat: entrySpeech,
    urgent: !(loadFailed && shellSpeaksFailure) && (loadFailed || incomplete || confirming),
  });

  const availabilitySummary = available.map(e => `${examChoiceId(e)}:${availabilityLabel(availabilityStatuses?.[examChoiceId(e)])}`).sort().join("|");
  const previousAvailability = useRef({ summary: availabilitySummary, incomplete });
  useEffect(() => {
    const previous = previousAvailability.current;
    previousAvailability.current = { summary: availabilitySummary, incomplete };
    if ((previous.summary !== availabilitySummary && (!incomplete || previous.incomplete))
      || (!incomplete && previous.incomplete)) {
      announce(`${t.availabilityUpdated} ${status} ${choiceSpeech} ${selectedNotice?.text ?? ""}`.trim());
    }
  }, [availabilitySummary, incomplete, status, choiceSpeech, selectedNotice]);

  const confirm = () => {
    if (selected) void testDayController.confirmExam(examChoiceId(selected));
  };

  return (
    <TestDayShell
      step="confirmExam"
      identity={identity}
      footer={
        <TestDayFooter
          secondary={
            <>
              {incomplete && !loadFailed ? (
                <Button variant="outline" size="exam" disabled={confirming}
                  onFocus={() => { retryFocused.current = true; }}
                  onBlur={event => { if (event.relatedTarget) retryFocused.current = false; }}
                  onClick={() => void testDayController.retryLoad()}>
                  {t.retryAvailability}
                </Button>
              ) : null}
              <Button variant="outline" size="exam" disabled={confirming} onClick={() => void testDayController.refreshSchedules()}>
                {testDay.refreshSchedules}
              </Button>
              <LogOutButton />
            </>
          }
          action={
            loadFailed
              ? {
                  label: t.retryAvailability,
                  onPress: () => void testDayController.retryLoad(),
                }
              : {
                  label: confirming ? t.confirming : t.action,
                  onPress: confirm,
                  disabled: confirming || !selected,
                }
          }
        />
      }
    >
      <h1 data-confirm-exam tabIndex={-1} className="m-0 text-3xl/snug font-semibold outline-none">
        {loadFailed ? t.availabilityError : several ? t.titleSeveral : t.titleOne}
      </h1>
      <section aria-label={c.introLabel}>
        <p className="m-0 max-w-225 text-base">
          {several ? t.leadSeveral : t.leadOne}
        </p>
      </section>

      {preferencesNotice.banner}
      {confirming && !loadFailed ? <StatusBanner tone="info">{c.loading}</StatusBanner> : null}
      {entryUnavailable ? <StatusBanner tone="danger" icon={<CircleAlert />}>{c.entryUnavailable}</StatusBanner> : null}

      {incomplete && !loadFailed ? <StatusBanner tone="danger">{t.availabilityIncomplete}</StatusBanner> : null}
      {loadFailed ? (
        <StatusBanner
          tone="danger"
          icon={<CircleAlert />}
        >
          {t.availabilityError}
        </StatusBanner>
      ) : null}

      {!several && selectedNotice?.warn ? (
        <StatusBanner tone="warning" icon={<CircleAlert />}>
          {selectedNotice.text}
        </StatusBanner>
      ) : null}
      {several ? (
        <div className="flex flex-wrap items-start justify-center gap-6">
          <FieldSet ref={choicesRef}
            onFocusCapture={event => { if (event.target instanceof HTMLElement && event.target.getAttribute("role") === "radio") focusedChoice.current = event.target.getAttribute("value"); }}
            onBlurCapture={event => { if (event.relatedTarget) focusedChoice.current = null; }}
            className="m-0 min-w-[17.5em] flex-[0_1_25em] gap-0 overflow-hidden rounded-lg border-2 border-input-border p-0">
            <FieldLegend className="sr-only">{t.legend}</FieldLegend>
            <div aria-hidden className="border-b-2 border-input-border bg-secondary px-[1.125em] py-[0.75em] text-base font-semibold text-muted-foreground">
              {t.legend}
            </div>
            <RadioGroup
              value={selected ? examChoiceId(selected) : ""}
              onValueChange={setSelectedId}
              disabled={confirming}
              onKeyDown={(event) => {
                if (confirming) return;
                const delta = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1
                  : event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 0;
                if (!delta) return;
                const index = available.findIndex((e) => examChoiceId(e) === (selected ? examChoiceId(selected) : ""));
                if (index >= 0) setSelectedId(examChoiceId(available[(index + delta + available.length) % available.length]));
              }}
              className="gap-[0.25em] p-[0.5em]"
            >
              {available.map((e) => {
                const id = examChoiceId(e);
                const checked = selected && examChoiceId(selected) === id;
                return (
                  <Field key={id} orientation="horizontal" className={cn("items-start gap-[0.875em] rounded-md px-[0.875em] py-[0.75em]", checked && "bg-[color-mix(in_srgb,var(--primary)_10%,var(--background))] shadow-[inset_4px_0_0_var(--color-primary)]")}>
                    <RadioGroupItem
                      id={`exam-choice-${id}`}
                      value={id}
                      aria-describedby={`availability-${id} details-${id}`}
                      className="mt-[0.25em]"
                    />
                    <FieldLabel htmlFor={`exam-choice-${id}`} className="w-full cursor-pointer font-normal">
                      <FieldContent className="gap-[0.125em]">
                        <FieldTitle className="text-lg font-semibold">{e.examName}</FieldTitle>
                        <FieldDescription id={`availability-${id}`} className="text-base text-foreground">
                          {known(e.subjectCode) ? <><span className="font-mono">{e.subjectCode}</span> ·{" "}</> : null}
                          {availabilityLabel(availabilityStatuses?.[id])}
                        </FieldDescription>
                      </FieldContent>
                    </FieldLabel>
                    <span id={`details-${id}`} className="sr-only">
                      {t.option(orEmpty(e.subjectCode), e.examName, formatTime(e.shiftStart), formatTime(e.shiftEnd), known(e.room) ? e.room : c.notAssigned, known(e.seat) ? e.seat : c.notAssigned)}
                    </span>
                  </Field>
                );
              })}
            </RadioGroup>
          </FieldSet>
          {selected ? (
            <div className="min-w-0 flex-[1_1_28em]">
              <ExamDetails {...detailsOf(selected)} />
            </div>
          ) : null}
        </div>
      ) : selected ? (
        <ExamDetails {...detailsOf(selected)} />
      ) : null}

      <p className="m-0 flex items-center justify-center gap-[0.625em] text-center text-base text-info-foreground">
        <Info aria-hidden className="size-[1.375em] shrink-0" />
        {t.notYours}
      </p>
    </TestDayShell>
  );
}

function NoExamView({
  identity,
  enrollments,
}: {
  identity: ReturnType<typeof useTestDayIdentity>;
  enrollments: ExamChoice[];
}) {
  const now = serverClock.now();
  const next = enrollments
    .filter((e) => Date.parse(e.checkInOpensAt) > now)
    .sort((a, b) => Date.parse(a.shiftStart) - Date.parse(b.shiftStart))[0];
  const line = next
    ? testDay.noExam.next(
        [orEmpty(next.subjectCode), next.examName].filter(Boolean).join(" "),
        formatDate(next.shiftStart),
        formatTime(next.shiftStart),
      )
    : testDay.noExam.noMore;

  const preferencesNotice = usePreferencesDefaultsNotice();
  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: preferencesNotice.speak(`${testDay.noExam.title}. ${line} ${testDay.noExam.lead}`),
    status: testDay.noExam.status,
    repeat: `${testDay.noExam.title}. ${line}`,
  });

  return (
    <TestDayShell
      step="confirmExam"
      identity={identity}
      footer={
        <TestDayFooter secondary={<Button variant="outline" size="exam" onClick={() => void testDayController.refreshSchedules()}>{testDay.refreshSchedules}</Button>} action={{ label: c.logOut, onPress: signOutAll }} />
      }
    >
      <h1 className="m-0 text-3xl/snug font-semibold outline-none">
        {testDay.noExam.title}
      </h1>
      <section aria-label={c.introLabel}>
        <p className="m-0 max-w-225 text-base">{testDay.noExam.lead}</p>
      </section>
      <StatusBanner tone="info" icon={<CalendarDays />}>
        {line}
      </StatusBanner>
      {preferencesNotice.banner}
    </TestDayShell>
  );
}

export function LogOutButton() {
  return (
    <Button variant="outline" size="exam" onClick={signOutAll}>
      {c.logOut}
    </Button>
  );
}
