import { useEffect, useRef, useState } from "react";
import { CircleAlert } from "lucide-react";
import { announce } from "@/shared/a11y/announcer";
import { Card } from "@/shared/ui/primitives";
import { useDeviceCheck } from "@/features/device-check";
import type {
  DeviceCheckResult,
  Phase,
  Ports,
} from "@/features/device-check";
import { EmbeddedContext } from "@/features/device-check";
import { PhaseContent } from "@/features/device-check";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter } from "../components/TestDayFooter";
import { StatusBanner } from "../components/StatusBanner";
import { useTestDayIdentity } from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";
import { testDayController } from "../runtime";
import type { DeviceResult } from "../machine/types";
import { formatTime } from "../format";
import { testDay } from "../strings";

const t = testDay.devices;

/** Pha chờ máy làm (đang dò / chờ trả lời Ctrl+1/2): nút chính tắt. */
const WAITING_PHASES = new Set<Phase>(["camera", "audio"]);

function toDeviceResult(result: DeviceCheckResult): DeviceResult {
  return {
    cameraOk: result.cameraDeviceId !== null,
    gestureAvailable: result.gestureAvailable,
    // `done` chỉ tới được khi SV đã nghe thấy âm thử (bất biến của device check).
    audioOk: true,
    cameraDeviceId: result.cameraDeviceId,
    audioOutputDeviceId: result.audioOutputDeviceId,
  };
}

/**
 * TD-04 Check devices (SCR-21, FR-37) trong khung test-day: dùng lại nguyên các
 * pha của device check (máy trạng thái + port thiết bị đã test), chỉ chuyển nút
 * chính xuống footer (S-4). Phím do hook device check giữ (Ctrl+Enter, Ctrl+1/2,
 * Ctrl+←/→, Ctrl+5), nên footer tắt shortcut riêng để không bấm hai lần.
 * Xong → gửi kết quả (POST …/device-check) → máy sang TD-05.
 */
export function DevicesRoute({ ports }: { ports?: Ports } = {}) {
  const { context } = useTestDayState((s) => s);
  const identity = useTestDayIdentity();
  const lastResult = useRef<DeviceResult | null>(null);
  const reportingRef = useRef(false);
  const [reporting, setReporting] = useState(false);
  const reportFailed = context.error === "deviceReport";

  const reportResult = (result: DeviceResult) => {
    if (reportingRef.current) return;
    reportingRef.current = true;
    setReporting(true);
    void testDayController.devicesDone(result).catch(() => {}).finally(() => {
      reportingRef.current = false;
      setReporting(false);
    });
  };

  const dc = useDeviceCheck({
    ports,
    introPrefix: testDay.checkIn.msg12,
    onDone: (result) => {
      const deviceResult = toDeviceResult(result);
      lastResult.current = deviceResult;
      reportResult(deviceResult);
    },
  });

  // Vào màn: tiêu đề tab + focus <h1>; lời dẫn do device check đọc (kèm MSG12).
  useEffect(() => {
    document.title = t.pageTitle;
    const h1 = document.querySelector("main h1");
    if (h1 instanceof HTMLElement) {
      h1.setAttribute("tabindex", "-1");
      h1.focus();
    }
  }, []);

  useEffect(() => {
    if (reportFailed)
      announce(`${testDay.common.errorPrefix} ${t.reportError}`, {
        assertive: true,
      });
  }, [reportFailed]);

  const retryReport = () => {
    if (lastResult.current)
      reportResult(lastResult.current);
  };

  const e = context.enrollment;
  const lead = context.status?.examOpen
    ? t.leadLate
    : t.lead(e ? formatTime(e.shiftStart) : "");

  return (
    <TestDayShell
      step="devices"
      identity={identity}
      footer={
        <TestDayFooter
          shortcut={false}
          loading={WAITING_PHASES.has(dc.phase) || reporting}
          action={
            reportFailed
              ? { label: testDay.common.retry, onPress: retryReport }
              : {
                  label: t.actions[dc.phase],
                  onPress: dc.primary,
                  disabled: WAITING_PHASES.has(dc.phase),
                }
          }
        />
      }
    >
      <h1 className="m-0 text-3xl/snug font-semibold outline-none">
        {t.title}
      </h1>
      <p className="m-0 max-w-225 text-base">{lead}</p>
      {reportFailed ? (
        <StatusBanner
          tone="danger"
          icon={<CircleAlert className="text-destructive" />}
        >
          {testDay.common.errorPrefix} {t.reportError}
        </StatusBanner>
      ) : null}
      <div className="max-w-[56em] text-base">
        <Card className="w-full gap-0 rounded-2xl py-0 text-base">
          <EmbeddedContext.Provider value>
            <PhaseContent dc={dc} />
          </EmbeddedContext.Provider>
        </Card>
      </div>
    </TestDayShell>
  );
}
