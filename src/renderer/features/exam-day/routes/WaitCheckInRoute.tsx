import { Button } from "@/shared/ui/primitives/button";
import { Clock, LoaderCircle } from "lucide-react";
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
import { formatTime } from "../format";
import { testDay } from "../strings";
import { LogOutButton } from "./ConfirmExamRoute";

const t = testDay.checkIn;
const c = testDay.common;

/**
 * TD-03 Wait for check-in (SCR-22). Không có việc gì để làm: MSG11 cho tới khi
 * giảng viên điểm danh trên SCR-40 → máy sang TD-04 và TD-04 đọc MSG12 ngay đầu
 * lời dẫn (một câu, vì announce() ghi đè). Nút chính tắt; "Choose another exam"
 * chỉ khi có nhiều ca chọn được.
 */
export function WaitCheckInRoute() {
  const { context } = useTestDayState((s) => s);
  const identity = useTestDayIdentity();
  const e = context.enrollment;
  const canChooseAnother = context.availableIds.length > 1;
  const message = context.entryStatus?.announcementText ?? t.msg11;

  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: `${t.title}. ${message}`,
    status: message,
    repeat: `${message} ${t.lead}`,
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
            label: t.action,
            onPress: () => {},
            disabled: true,
            disabledIcon: <Clock aria-hidden className="size-[1.25em]" />,
          }}
        />
      }
    >
      <h1 className="m-0 text-3xl/snug font-semibold outline-none">
        {t.title}
      </h1>
      <p className="m-0 max-w-225 text-base">{t.lead}</p>
      <StatusBanner
        tone="info"
        icon={<LoaderCircle className="motion-safe:animate-spin" />}
      >
        {message}
      </StatusBanner>
      {e ? (
        <ExamDetails
          code={e.subjectCode}
          title={testDay.confirm.examTitle(e.examName, e.subjectName)}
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
