import { Clock, LoaderCircle } from "lucide-react";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter } from "../components/TestDayFooter";
import { StatusBanner } from "../components/StatusBanner";
import { ExamDetails } from "../components/ExamDetails";
import { useTestDayIdentity, useTestDayScreen } from "../hooks/useTestDayScreen";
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

  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: `${t.title}. ${t.msg11}`,
    status: t.msg11,
    repeat: `${t.msg11} ${t.lead}`,
  });

  return (
    <TestDayShell
      step="checkIn"
      identity={identity}
      footer={
        <TestDayFooter
          status={t.status}
          secondary={
            <>
              {canChooseAnother ? (
                <button
                  type="button"
                  onClick={() => testDayController.chooseAnother()}
                  className="min-h-15 rounded-md px-3 text-lg font-semibold text-foreground underline-offset-4 hover:underline"
                >
                  {t.chooseAnother}
                </button>
              ) : null}
              <LogOutButton />
            </>
          }
          action={{
            label: t.action,
            onPress: () => {},
            disabled: true,
            disabledIcon: <Clock aria-hidden className="size-5" />,
          }}
        />
      }
    >
      <h1 className="m-0 text-4xl/snug font-semibold outline-none">{t.title}</h1>
      <p className="m-0 max-w-225 text-xl">{t.lead}</p>
      <StatusBanner tone="info" icon={<LoaderCircle className="motion-safe:animate-spin" />}>
        {t.msg11}
      </StatusBanner>
      {e ? (
        <ExamDetails
          code={e.subjectCode}
          title={testDay.confirm.examTitle(e.examName, e.subjectName)}
          columns={3}
          items={[
            { label: c.shift, value: `${formatTime(e.shiftStart)} – ${formatTime(e.shiftEnd)}` },
            { label: c.room, value: e.room, mono: true },
            { label: c.seat, value: e.seat, mono: true },
          ]}
        />
      ) : null}
    </TestDayShell>
  );
}
