import { CircleAlert } from "lucide-react";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter } from "../components/TestDayFooter";
import { StatusBanner } from "../components/StatusBanner";
import {
  useTestDayIdentity,
  useTestDayScreen,
} from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";
import { signOutAll } from "../runtime";
import { testDay } from "@/strings";

const t = testDay.ended;

/**
 * Hết ca / ca bị hủy / đã nộp trước khi vào thi (spec §5: "This exam has ended.
 * Please contact the lecturer."). Việc duy nhất: đăng xuất.
 */
export function EndedRoute() {
  const reason = useTestDayState((s) => s.context.endedReason) ?? "shiftEnded";
  const identity = useTestDayIdentity();
  const title = t.title[reason];
  const message = useTestDayState((s) => s.context.entryStatus?.announcementText) ?? t.lead;

  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: [{ id: "ended-message" }],
    status: t.status,
    repeat: `${title}. ${message}`,
  });

  return (
    <TestDayShell
      step="start"
      identity={identity}
      footer={
        <TestDayFooter
          action={{ label: testDay.common.logOut, onPress: signOutAll }}
        />
      }
    >
      <h1 className="m-0 text-3xl/snug font-semibold outline-none">{title}</h1>
      <StatusBanner id="ended-message" tone="warning" icon={<CircleAlert />}>
        {message}
      </StatusBanner>
    </TestDayShell>
  );
}
