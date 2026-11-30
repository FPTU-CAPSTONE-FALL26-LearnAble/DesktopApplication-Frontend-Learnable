import { useEffect, useRef, useState } from "react";
import { useDeviceCheck } from "@/features/device-check";
import type { DeviceCheckResult, Ports } from "@/features/device-check";
import { DeviceCheckScreen, EmbeddedContext, NotHeardButton, primaryLabel } from "@/features/device-check";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter } from "../components/TestDayFooter";
import { useTestDayIdentity } from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";
import { testDayController } from "../runtime";
import type { DeviceResult } from "../machine/types";
import { formatTime } from "../format";
import { testDay } from "@/strings";
import { installedGestureSetup } from "../gestureSetup";
import { DEFAULT_GESTURE_SETUP } from "@/lib/gesture/configuration";
import type { GestureSetup } from "@shared/domain/gestures";

const t = testDay.devices;

function toDeviceResult(result: DeviceCheckResult, gestures: GestureSetup): DeviceResult {
  return {
    cameraOk: result.cameraDeviceId !== null,
    gestureAvailable: result.gestureAvailable && gestures.settings.enabled,
    gestures: gestures.settings,
    gestureVersion: gestures.version,
    // The check only finishes once the student heard the test sound (the device check's invariant).
    audioOk: true,
    cameraDeviceId: result.cameraDeviceId,
    audioOutputDeviceId: result.audioOutputDeviceId,
    microphoneOk: result.microphoneOk,
  };
}

/**
 * TD-04 Check devices (SCR-21, FR-37) in the test-day frame: the one-screen device check, with its main action in the
 * footer (S-4): the label says what the check needs next, ending with "Yes, I hear it", which finishes the check.
 * "No, I don't hear it" (Ctrl+2) sits beside it while the test sound is asked about. The device check hook owns the
 * keys (Ctrl+Enter, Ctrl+2, Ctrl+3, Ctrl+5), so the footer's own shortcut is off.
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
  const asking = dc.state.speaker.status === "asking" && dc.blocker === null;

  return (
    <TestDayShell
      step="devices"
      identity={identity}
      footer={
        <TestDayFooter
          shortcut={false}
          loading={dc.blocker === "camera-checking" || pending}
          action={{
            label: primaryLabel(dc),
            onPress: dc.primary,
            disabled: dc.blocker === "camera-checking",
          }}
          secondary={asking ? <NotHeardButton dc={dc} className="max-h-[3.5em]" /> : undefined}
        />
      }
    >
      <EmbeddedContext.Provider value>
        <DeviceCheckScreen dc={dc} title={t.title} note={timing} />
      </EmbeddedContext.Provider>
    </TestDayShell>
  );
}
