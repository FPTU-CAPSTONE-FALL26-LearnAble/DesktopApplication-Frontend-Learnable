import { Button } from "@/shared/ui/primitives/button";
import { entryMessage } from "../entryMessage";
import { CircleAlert, Clock, LoaderCircle } from "lucide-react";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter } from "../components/TestDayFooter";
import { StatusBanner } from "../components/StatusBanner";
import { ExamDetails } from "../components/ExamDetails";
import {
  useTestDayIdentity,
  useTestDayScreen,
} from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";
import { testDayController } from "../runtime";
import { formatTime, orEmpty } from "../format";
import { testDay } from "@/strings";
import { isBlockedEntry } from "@shared/domain/entry-status";
import { LogOutButton } from "./ConfirmExamRoute";

const t = testDay.checkIn;
const c = testDay.common;

/**
 * TD-03 Wait for check-in (SCR-22) and blocked entry states (Absent or unrecognised).
 * Keeps polling entry status until the student is allowed to wait or start.
 */
export function WaitCheckInRoute() {
  const { context } = useTestDayState((s) => s);
  const identity = useTestDayIdentity();
  const e = context.enrollment;
  const canChooseAnother = context.availableIds.length > 1;
  const entryStatus = context.entryStatus;
  const blocked = entryStatus ? isBlockedEntry(entryStatus) : false;
  const title = entryStatus?.state === "Absent" ? t.absentTitle : blocked ? t.blockedTitle : t.title;
  const lead = blocked ? t.blockedLead : t.lead;
  // Checked in but not let on yet: the exam service says "wait for the exam to be opened", yet the device check and
  // consent still come first, so this screen says what is next instead.
  const message = !blocked && entryStatus?.state === "WaitingForOpen" ? t.checkedIn
    : entryMessage(entryStatus, e?.shiftStart) ?? (blocked ? testDay.entryMessages.blockedUnknown : t.msg11);
  const spoken = blocked ? `${message} ${lead}` : message;

  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: `${title}. ${spoken}`,
    status: spoken,
    // Once per state change: a reworded announcement for the same state on a later poll is not spoken again.
    announceWhenChanged: entryStatus ? `${entryStatus.state}:${entryStatus.messageCode}` : undefined,
    repeat: `${message} ${lead}`,
    // Becoming blocked is urgent; becoming checked in (MSG12) is announced politely; ordinary waiting stays quiet.
    urgent: blocked,
    announceChanges: !blocked && entryStatus?.state === "WaitingForOpen",
  });

  return (
    <TestDayShell
      step="checkIn"
      identity={identity}
      footer={
        <TestDayFooter
          secondary={
            <>
              {canChooseAnother ? (
                <Button
                  variant="ghost"
                  size="xl"
                  onClick={() => testDayController.chooseAnother()}
                >
                  {t.chooseAnother}
                </Button>
              ) : null}
              <LogOutButton />
            </>
          }
          action={{
            label: blocked ? t.blockedAction : t.action,
            onPress: () => {},
            disabled: true,
            disabledIcon: <Clock aria-hidden data-icon="inline-start" />,
          }}
        />
      }
    >
      <h1 className="m-0 text-3xl/snug font-semibold outline-none">
        {title}
      </h1>
      <section aria-label={testDay.common.introLabel}>
        <p className="m-0 max-w-225 text-base">{lead}</p>
      </section>
      <StatusBanner
        tone={blocked ? "warning" : "info"}
        icon={blocked ? <CircleAlert /> : <LoaderCircle className="motion-safe:animate-spin" />}
      >
        {message}
      </StatusBanner>
      {e ? (
        <ExamDetails
          code={orEmpty(e.subjectCode)}
          title={testDay.confirm.examTitle(e.examName, orEmpty(e.subjectName))}
          columns={3}
          items={[
            {
              label: c.shift,
              value: `${formatTime(e.shiftStart)} – ${formatTime(e.shiftEnd)}`,
            },
            { label: c.room, value: e.room, mono: true },
            { label: c.seat, value: e.seat, mono: true },
          ]}
        />
      ) : null}
    </TestDayShell>
  );
}
