import { Button } from "@/shared/ui/primitives/button";
import { useState } from "react";
import { CalendarDays, CircleAlert, Clock, Info } from "lucide-react";
import type { Enrollment } from "@shared/domain/enrollment";
import { serverClock } from "@/lib/time/serverClock";
import { cn } from "@/shared/ui/cn";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter } from "../components/TestDayFooter";
import { StatusBanner } from "../components/StatusBanner";
import { ExamDetails } from "../components/ExamDetails";
import {
  useTestDayIdentity,
  useTestDayScreen,
} from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";
import { signOutAll, testDayController } from "../runtime";
import { formatDate, formatTime } from "../format";
import { testDay } from "../strings";

const t = testDay.confirm;
const c = testDay.common;

function detailsOf(e: Enrollment) {
  return {
    code: e.subjectCode,
    title: t.examTitle(e.examName, e.subjectName),
    meta: t.when(
      c.today(formatDate(e.shiftStart)),
      formatTime(e.shiftStart),
      formatTime(e.shiftEnd),
      e.durationMinutes,
    ),
    items: [
      { label: c.room, value: e.room, mono: true },
      { label: c.seat, value: e.seat, mono: true },
    ],
  };
}

function speakOne(e: Enrollment) {
  return t.speakOne(
    e.subjectCode,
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
    context.availableIds.includes(e.enrollmentId),
  );
  return (
    <ChooseView
      identity={identity}
      enrollments={context.enrollments}
      available={available}
      confirming={step === "loading"}
      loadFailed={step === "loading" && context.error === "load"}
    />
  );
}

function ChooseView({
  identity,
  enrollments,
  available,
  confirming,
  loadFailed,
}: {
  identity: ReturnType<typeof useTestDayIdentity>;
  enrollments: Enrollment[];
  available: Enrollment[];
  confirming: boolean;
  loadFailed: boolean;
}) {
  const several = available.length > 1;
  const [selectedId, setSelectedId] = useState(
    available[0]?.enrollmentId ?? "",
  );
  const selected =
    available.find((e) => e.enrollmentId === selectedId) ?? available[0];

  const status = loadFailed
    ? c.loadError
    : confirming
      ? c.loading
      : several
        ? t.statusSeveral
        : t.statusOne;

  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: several ? t.speakSeveral : selected ? speakOne(selected) : null,
    status,
    repeat: several ? t.speakSeveral : selected ? speakOne(selected) : status,
    urgent: loadFailed,
  });

  const confirm = () => {
    if (selected) void testDayController.confirmExam(selected.enrollmentId);
  };

  return (
    <TestDayShell
      step="confirmExam"
      identity={identity}
      footer={
        <TestDayFooter
          secondary={<LogOutButton />}
          action={
            loadFailed
              ? {
                  label: c.retry,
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
      <h1 className="m-0 text-3xl/snug font-semibold outline-none">
        {several ? t.titleSeveral : t.titleOne}
      </h1>
      <p className="m-0 max-w-225 text-base">
        {several ? t.leadSeveral : t.leadOne}
      </p>

      {loadFailed ? (
        <StatusBanner
          tone="danger"
          icon={<CircleAlert className="text-destructive" />}
        >
          {c.errorPrefix} {c.loadError}
        </StatusBanner>
      ) : null}

      {several ? (
        <div className="flex flex-wrap items-start gap-6">
          <fieldset className="m-0 min-w-[17.5em] flex-[0_1_25em] overflow-hidden rounded-lg border border-foreground/40 p-0">
            <legend className="sr-only">{t.legend}</legend>
            <div
              aria-hidden
              className="border-b border-border bg-secondary px-[1.125em] py-[0.75em] text-base font-semibold text-muted-foreground"
            >
              {t.legend}
            </div>
            <div className="flex flex-col gap-[0.25em] p-[0.5em]">
              {enrollments.map((e) => {
                const isAvailable = available.includes(e);
                const checked = selected?.enrollmentId === e.enrollmentId;
                return (
                  <label
                    key={e.enrollmentId}
                    className={cn(
                      "flex items-start gap-[0.875em] rounded-md px-[0.875em] py-[0.75em] text-base",
                      isAvailable ? "cursor-pointer" : "text-muted-foreground",
                      checked &&
                        "bg-brand-50 shadow-[inset_4px_0_0_var(--color-primary)]",
                    )}
                  >
                    <input
                      type="radio"
                      name="exam"
                      value={e.enrollmentId}
                      checked={checked}
                      disabled={!isAvailable || confirming}
                      onChange={() => setSelectedId(e.enrollmentId)}
                      aria-label={t.option(
                        e.subjectCode,
                        e.examName,
                        formatTime(e.shiftStart),
                        formatTime(e.shiftEnd),
                        e.room,
                        e.seat,
                      )}
                      className="mt-[0.25em] size-[1.375em] shrink-0 accent-primary"
                    />
                    <span className="flex flex-col gap-[0.125em]">
                      <span className="text-lg font-semibold">
                        {e.examName}
                      </span>
                      <span className="text-base">
                        <span className="font-mono">{e.subjectCode}</span> ·{" "}
                        {isAvailable ? (
                          t.availableNow
                        ) : (
                          <span className="inline-flex items-center gap-[0.375em]">
                            <Clock aria-hidden className="size-[1em]" />
                            {Date.parse(e.shiftEnd) <= serverClock.now()
                              ? t.finished
                              : t.opensAt(formatTime(e.checkInOpensAt))}
                          </span>
                        )}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          {selected ? (
            <div className="min-w-0 flex-[1_1_28em]">
              <ExamDetails {...detailsOf(selected)} />
            </div>
          ) : null}
        </div>
      ) : selected ? (
        <ExamDetails {...detailsOf(selected)} />
      ) : null}

      <p className="m-0 flex items-center gap-[0.625em] text-base text-info-foreground">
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
  enrollments: Enrollment[];
}) {
  const now = serverClock.now();
  const next = enrollments
    .filter((e) => Date.parse(e.checkInOpensAt) > now)
    .sort((a, b) => Date.parse(a.shiftStart) - Date.parse(b.shiftStart))[0];
  const line = next
    ? testDay.noExam.next(
        `${next.subjectCode} ${next.examName}`,
        formatDate(next.shiftStart),
        formatTime(next.shiftStart),
      )
    : testDay.noExam.noMore;

  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: `${testDay.noExam.title}. ${line} ${testDay.noExam.lead}`,
    status: testDay.noExam.status,
    repeat: `${testDay.noExam.title}. ${line}`,
  });

  return (
    <TestDayShell
      step="confirmExam"
      identity={identity}
      footer={
        <TestDayFooter action={{ label: c.logOut, onPress: signOutAll }} />
      }
    >
      <h1 className="m-0 text-3xl/snug font-semibold outline-none">
        {testDay.noExam.title}
      </h1>
      <p className="m-0 max-w-225 text-base">{testDay.noExam.lead}</p>
      <StatusBanner tone="info" icon={<CalendarDays />}>
        {line}
      </StatusBanner>
    </TestDayShell>
  );
}

export function LogOutButton() {
  return (
    <Button variant="ghost" size="xl" onClick={signOutAll}>
      {c.logOut}
    </Button>
  );
}
