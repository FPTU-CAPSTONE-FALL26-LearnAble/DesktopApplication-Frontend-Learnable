import { useEffect, useRef, useState } from "react";
import { Button, Kbd } from "@/shared/ui/primitives";
import { useDeviceCheck } from "@/features/device-check";
import type {
  DeviceCheckResult,
  Phase,
  Ports,
} from "@/features/device-check";
import {
  DeviceCheckPage,
  DoneTimer,
  EmbeddedContext,
  PhaseContent,
  deviceCheckStrings,
} from "@/features/device-check";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter } from "../components/TestDayFooter";
import { useTestDayIdentity } from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";
import { testDayController } from "../runtime";
import type { DeviceResult } from "../machine/types";
import { formatTime } from "../format";
import { testDay } from "../strings";
import { installedGestureSetup } from "../gestureSetup";
import { DEFAULT_GESTURE_SETUP } from "@/lib/gesture/configuration";
import type { GestureSetup } from "@shared/domain/gestures";

const t = testDay.devices;

/** Pha chờ máy làm (đang dò camera, đang ghi âm): nút chính tắt. */
const WAITING_PHASES = new Set<Phase>(["camera", "recording"]);
/** Yes / No questions: the main button answers Yes (Ctrl+1), No (Ctrl+2) sits beside it. */
const QUESTION_PHASES = new Set<Phase>(["audio", "playback"]);

function toDeviceResult(result: DeviceCheckResult, gestures: GestureSetup): DeviceResult {
  return {
    cameraOk: result.cameraDeviceId !== null,
    gestureAvailable: result.gestureAvailable && gestures.settings.enabled,
    gestures: gestures.settings,
    gestureVersion: gestures.version,
    // `done` chỉ tới được khi SV đã nghe thấy âm thử (bất biến của device check).
    audioOk: true,
    cameraDeviceId: result.cameraDeviceId,
    audioOutputDeviceId: result.audioOutputDeviceId,
    microphoneOk: result.microphoneOk,
  };
}

/**
 * TD-04 Check devices (SCR-21, FR-37) trong khung test-day: dùng lại nguyên các
 * pha của device check (máy trạng thái + port thiết bị đã test) và bố cục chung
 * (tiêu đề, thanh tiến độ, nội dung bước); các nút hành động nằm ở footer (S-4):
 * ở bước loa nút chính là "Yes, I hear it" (Ctrl+1) kèm "No" (Ctrl+2), ở bước
 * cuối là đếm ngược + "Stop timer" (Ctrl+3). Phím do hook device check giữ
 * (Ctrl+Enter, Ctrl+1..4, Ctrl+5), nên footer tắt shortcut riêng.
 * Completion records readiness locally; authoritative entry status controls TD-05.
 */
export function DevicesRoute({ ports }: { ports?: Ports } = {}) {
  const { context } = useTestDayState((s) => s);
  const identity = useTestDayIdentity();
  const pendingRef = useRef(false);
  const [pending, setPending] = useState(false);
  // The settings installed on this computer at sign-in (or the built-in ones), fixed for this pre-flight.
  const [gestures] = useState(() => Promise.resolve(installedGestureSetup()));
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
  const timing = !e ? undefined : context.entryStatus?.canStartExam
    ? t.leadLate(formatTime(e.shiftEnd))
    : t.lead(formatTime(e.shiftStart));
  const audio = deviceCheckStrings.ui.audio;

  return (
    <TestDayShell
      step="devices"
      identity={identity}
      footer={
        <TestDayFooter
          shortcut={false}
          loading={WAITING_PHASES.has(dc.phase) || pending}
          leading={dc.phase === "done" ? <DoneTimer dc={dc} /> : undefined}
          action={{
            label: t.actions[dc.phase],
            onPress: QUESTION_PHASES.has(dc.phase) ? dc.heard : dc.primary,
            disabled: WAITING_PHASES.has(dc.phase),
            shortcut: QUESTION_PHASES.has(dc.phase) ? { keys: "Ctrl + 1", aria: "Control+1" } : undefined,
          }}
          secondary={QUESTION_PHASES.has(dc.phase) ? (
            <Button size="xl" variant="outline" className="max-h-[3.5em]" onClick={dc.notHeard} aria-keyshortcuts="Control+2">
              {dc.phase === "playback" ? deviceCheckStrings.ui.mic.no : audio.no}
              <Kbd size="exam" aria-hidden>Ctrl + 2</Kbd>
            </Button>
          ) : undefined}
        />
      }
    >
      <EmbeddedContext.Provider value>
        <DeviceCheckPage phase={dc.phase} title={t.title}>
          <PhaseContent dc={dc} introNote={timing} />
        </DeviceCheckPage>
      </EmbeddedContext.Provider>
    </TestDayShell>
  );
}
