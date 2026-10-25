import { useState } from "react";
import { CircleCheck, Clock, LoaderCircle } from "lucide-react";
import { useRouteAnnouncer } from "@/shared/a11y/useRouteAnnouncer";
import { announce } from "@/shared/a11y/announcer";
import { useKeymap } from "@/lib/keymap/useKeymap";
import { TestDayShell } from "@/features/test-day/components/TestDayShell";
import { TestDayFooter } from "@/features/test-day/components/TestDayFooter";
import { StatusBanner } from "@/features/test-day/components/StatusBanner";
import { ExamDetails } from "@/features/test-day/components/ExamDetails";

const NOT_CHECKED_IN = "You are not checked in yet. Please wait for the lecturer to check you in.";
const CHECKED_IN = "You are checked in. Next, check your camera and speakers.";

/**
 * Demo P1 — khung test-day (style B) dựng trên TD-03 với dữ liệu giả, để soi
 * giao diện khi chưa có máy trạng thái / API. Nút "Simulate check-in" chỉ có ở
 * demo này.
 */
export function TestDayShellDemoRoute() {
  const [checkedIn, setCheckedIn] = useState(false);
  const [continued, setContinued] = useState(false);
  const status = checkedIn ? CHECKED_IN : NOT_CHECKED_IN;

  useRouteAnnouncer("Wait for check-in — LearnAble", "Wait for check-in");
  useKeymap((action) => {
    if (action.kind === "repeat") announce(status);
  });

  const simulateCheckIn = () => {
    setCheckedIn(true);
    announce(CHECKED_IN);
  };

  return (
    <TestDayShell
      step="checkIn"
      identity={{ name: "[Student name]", studentId: "[Student ID]" }}
      footer={
        <TestDayFooter
          status={
            continued
              ? "Continue pressed (demo)."
              : checkedIn
                ? "Opens by itself after the message."
                : "This step finishes by itself."
          }
          action={
            checkedIn
              ? { label: "Continue", onPress: () => setContinued(true) }
              : {
                  label: "Waiting for check-in",
                  onPress: () => {},
                  disabled: true,
                  disabledIcon: <Clock aria-hidden className="size-5" />,
                }
          }
          secondary={
            <a href="#/dang-nhap" className="px-3 py-4 text-lg font-semibold text-foreground">
              Log out
            </a>
          }
        />
      }
    >
      <h1 className="m-0 text-4xl/snug font-semibold">Wait for check-in</h1>
      <p className="m-0 max-w-225 text-xl">
        The lecturer will come to your seat and check you in. You don't need to do anything: the
        app moves on by itself.
      </p>
      <StatusBanner
        tone={checkedIn ? "success" : "info"}
        icon={
          checkedIn ? <CircleCheck /> : <LoaderCircle className="motion-safe:animate-spin" />
        }
      >
        {status}
      </StatusBanner>
      <ExamDetails
        code="[SUBJECT CODE]"
        title="[Exam name] · [Subject name]"
        columns={3}
        items={[
          { label: "Shift", value: "[hh:mm] – [hh:mm]" },
          { label: "Room", value: "[ROOM CODE]", mono: true },
          { label: "Seat", value: "[SEAT]", mono: true },
        ]}
      />
      {checkedIn ? null : (
        <button
          type="button"
          onClick={simulateCheckIn}
          className="self-start rounded-md border border-dashed border-brand-700 px-3 py-1.5 text-base font-semibold text-brand-700"
        >
          Demo only: simulate check-in
        </button>
      )}
    </TestDayShell>
  );
}
