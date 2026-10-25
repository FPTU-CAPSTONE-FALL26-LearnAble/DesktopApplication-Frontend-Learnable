import { CircleAlert } from "lucide-react";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter } from "../components/TestDayFooter";
import { StatusBanner } from "../components/StatusBanner";
import { useTestDayIdentity, useTestDayScreen } from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";
import { signOutAll } from "../runtime";
import { testDay } from "../strings";

const t = testDay.ended;

/**
 * Hết ca / ca bị hủy / đã nộp trước khi vào thi (spec §5: "This exam has ended.
 * Please contact the lecturer."). Việc duy nhất: đăng xuất.
 */
export function EndedRoute() {
  const reason = useTestDayState((s) => s.context.endedReason) ?? "shiftEnded";
  const identity = useTestDayIdentity();
  const title = t.title[reason];

  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: `${title}. ${t.lead}`,
    status: t.status,
    repeat: `${title}. ${t.lead}`,
  });

  return (
    <TestDayShell
      step="start"
      identity={identity}
      footer={
        <TestDayFooter
          status={t.status}
          action={{ label: testDay.common.logOut, onPress: signOutAll }}
        />
      }
    >
      <h1 className="m-0 text-4xl/snug font-semibold outline-none">{title}</h1>
      <StatusBanner tone="warning" icon={<CircleAlert />}>
        {t.lead}
      </StatusBanner>
    </TestDayShell>
  );
}
