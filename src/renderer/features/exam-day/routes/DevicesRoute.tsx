import { useEffect, useRef, useState } from "react";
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
import { useTestDayIdentity } from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";
import { testDayController } from "../runtime";
import type { DeviceResult } from "../machine/types";
import { formatTime } from "../format";
import { testDay } from "../strings";
import { readGestureSetup } from "../gestureSetup";
import { DEFAULT_GESTURE_SETUP } from "@/lib/gesture/configuration";
import type { GestureSetup } from "@shared/domain/gestures";

const t = testDay.devices;

/** Pha chờ máy làm (đang dò / chờ trả lời Ctrl+1/2): nút chính tắt. */
const WAITING_PHASES = new Set<Phase>(["camera", "audio"]);

function toDeviceResult(result: DeviceCheckResult, gestures: GestureSetup): DeviceResult {
  return {
    cameraOk: result.cameraDeviceId !== null,
    gestureAvailable: result.gestureAvailable && gestures.settings.enabled,
    gestures: gestures.settings,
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
 * Completion records readiness locally; authoritative entry status controls TD-05.
 */
export function DevicesRoute({ ports }: { ports?: Ports } = {}) {
  const { context } = useTestDayState((s) => s);
  const identity = useTestDayIdentity();
  const pendingRef = useRef(false);
  const [pending, setPending] = useState(false);
  // Read once per pre-flight, before the camera check asks about gestures; never rejects.
  const [gestures] = useState(readGestureSetup);
  // The camera step waits for the read, so it has settled whenever gesture input could be offered. Without a camera
  // the check can finish first; gestures are unavailable then and the built-in settings are handed on.
  const gestureSetup = useRef<GestureSetup>(DEFAULT_GESTURE_SETUP);
  useEffect(() => {
    void gestures.then((setup) => { gestureSetup.current = setup; });
  }, [gestures]);

  const recordResult = (result: DeviceResult) => {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    void testDayController.devicesDone(result).catch(() => {}).finally(() => {
      pendingRef.current = false;
      setPending(false);
    });
  };

  const dc = useDeviceCheck({
    ports,
    introPrefix: testDay.checkIn.msg12,
    gestures,
    onDone: (result) => {
      recordResult(toDeviceResult(result, gestureSetup.current));
    },
  });

  // Device check owns entry focus and its checked-in context.
  useEffect(() => {
    document.title = t.pageTitle;
  }, []);

  const e = context.enrollment;
  const lead = context.entryStatus?.canStartExam
    ? t.leadLate
    : t.lead(e ? formatTime(e.shiftStart) : "");

  return (
    <TestDayShell
      step="devices"
      identity={identity}
      footer={
        <TestDayFooter
          shortcut={false}
          loading={WAITING_PHASES.has(dc.phase) || pending}
          action={{
            label: t.actions[dc.phase],
            onPress: dc.primary,
            disabled: WAITING_PHASES.has(dc.phase),
          }}
        />
      }
    >
      <h1 className="m-0 text-3xl/snug font-semibold outline-none">
        {t.title}
      </h1>
      <p className="m-0 max-w-225 text-base">{lead}</p>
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
