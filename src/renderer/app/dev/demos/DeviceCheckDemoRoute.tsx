import { useNavigate } from "react-router";
import { DevicesRoute } from "@/features/exam-day";
import type { Ports } from "@/features/device-check";

/**
 * Demo of the device check (SCR-21, FR-37): the real TD-04 screen, test-day frame included, outside the test-day
 * flow. The result goes nowhere; finishing returns to the demo home. `ports` are injected in tests.
 */
export function DeviceCheckDemoRoute({
  ports,
  doneTo = "/desktop-demos/home",
}: { ports?: Ports; doneTo?: string } = {}) {
  const navigate = useNavigate();
  return (
    <DevicesRoute
      ports={ports}
      onResult={async () => { navigate(doneTo, { replace: true }); }}
    />
  );
}
