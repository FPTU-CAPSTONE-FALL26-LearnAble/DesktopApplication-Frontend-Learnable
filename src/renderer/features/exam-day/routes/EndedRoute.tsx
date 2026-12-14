import { useEffect } from "react";
import { entryMessage } from "../entryMessage";
import { CircleAlert, Clock } from "lucide-react";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter } from "../components/TestDayFooter";
import { StatusBanner } from "../components/StatusBanner";
import {
  useTestDayIdentity,
  useTestDayScreen,
} from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";
import { checkOutWatcher, signOutAll } from "../runtime";
import { testDay } from "@/strings";

const t = testDay.ended;

/**
 * Hết ca / ca bị hủy / đã nộp trước khi vào thi (spec §5: "This exam has ended.
 * Please contact the lecturer."). Việc duy nhất: đăng xuất — except after submitting, when the student first waits
 * for the lecturer to check them out.
 */
export function EndedRoute() {
  const reason = useTestDayState((s) => s.context.endedReason) ?? "shiftEnded";
  const identity = useTestDayIdentity();
  const title = t.title[reason];
  // Submitted but not yet checked out: the lecturer must check the student out first, so this screen waits for it
  // (and moves to "checked out" by itself) instead of offering to log out.
  const waiting = reason === "submitted";
  const announcement = useTestDayState((s) => entryMessage(s.context.entryStatus, s.context.enrollment?.shiftStart));
  // The exam service's message leads, in English (after submitting, it already says to wait for the lecturer).
  // Checked out: the exam service's words would only repeat the heading.
  const message = reason === "checkedOut" ? t.checkedOutLead : announcement ?? (waiting ? testDay.checkOut.waiting : t.lead);
  useEffect(() => (waiting ? checkOutWatcher.watch() : undefined), [waiting]);

  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: `${title}. ${message}`,
    // Waiting, then checked out: the change is said, so a student who cannot see the screen knows they may leave.
    status: waiting ? message : reason === "checkedOut" ? `${title}. ${message}` : t.status,
    announceChanges: true,
    repeat: `${title}. ${message}`,
  });

  return (
    <TestDayShell
      step="start"
      identity={identity}
      footer={
        <TestDayFooter
          action={waiting
            ? { label: testDay.checkOut.checkAgain, onPress: () => void checkOutWatcher.checkNow() }
            : { label: testDay.common.logOut, onPress: signOutAll }}
        />
      }
    >
      <h1 className="m-0 text-3xl/snug font-semibold outline-none">{title}</h1>
      <StatusBanner tone={waiting ? "info" : "warning"} icon={waiting ? <Clock /> : <CircleAlert />}>
        {message}
      </StatusBanner>
    </TestDayShell>
  );
}
