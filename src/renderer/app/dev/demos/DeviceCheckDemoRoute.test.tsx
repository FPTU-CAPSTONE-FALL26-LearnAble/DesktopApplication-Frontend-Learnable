import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { DeviceCheckDemoRoute } from "./DeviceCheckDemoRoute";
import { MIC_WAIT_MS, type Ports } from "@/features/device-check";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";
import { deviceCheck as t, testDay } from "@/strings";
import type { CameraProbeResult } from "@shared/domain/devices";

type Device = { deviceId: string; label: string };

/** Fake devices. With `mic`, `speak()` makes the microphone hear a voice. */
function fakePorts(over?: {
  cameras?: Device[];
  probe?: () => CameraProbeResult;
  outputs?: Device[];
  openPreview?: Ports["camera"]["openPreview"];
  mic?: boolean;
}) {
  let hear: ((level: number, voiced: boolean) => void) | undefined;
  const playTone = vi.fn(async (_deviceId: string) => {});
  const probe = vi.fn(async () => over?.probe?.() ?? { ok: true as const, gestureAvailable: true });
  const ports: Ports = {
    camera: {
      list: async () => over?.cameras ?? [{ deviceId: "c1", label: "Cam 1" }],
      probe,
      openPreview: over?.openPreview,
    },
    audio: {
      list: async () => over?.outputs ?? [{ deviceId: "o1", label: "Out 1" }],
      playTone,
      stop: () => {},
    },
    microphone: over?.mic
      ? {
          list: async () => [{ deviceId: "m1", label: "Mic 1" }],
          listen: async (_deviceId, onLevel) => { hear = onLevel; return () => { hear = undefined; }; },
          stop: () => {},
        }
      : undefined,
    announce: () => {},
  };
  const speak = () => act(() => { for (let i = 0; i < 3; i++) hear?.(0.8, true); });
  return { ports, playTone, probe, speak, listening: () => hear !== undefined };
}

function renderRoute(ports: Ports) {
  return render(
    <MemoryRouter initialEntries={["/kiem-tra-thiet-bi"]}>
      <Routes>
        <Route path="/kiem-tra-thiet-bi" element={<DeviceCheckDemoRoute ports={ports} doneTo="/cho-thi" />} />
        <Route path="/cho-thi" element={<div>WAITING SCREEN</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

const ctrl = (key: string) => fireEvent.keyDown(window, { key, ctrlKey: true });
const announcements = vi.hoisted(() => vi.fn());
vi.mock("@/shared/a11y/announcer", () => ({ announce: announcements }));
// A computer with the university's gesture settings installed, so no "built-in settings in use" notice is added.
vi.mock("@/features/exam-day/gestureSetup", async (original) => {
  const { DEFAULT_GESTURE_SETUP } = await import("@/lib/gesture/configuration");
  return { ...(await original<object>()), installedGestureSetup: () => ({ ...DEFAULT_GESTURE_SETUP, source: "configured" }) };
});
const row = (name: string) => within(screen.getByRole("region", { name }));

afterEach(() => {
  announcements.mockClear();
  vi.useRealTimers();
});

describe("DeviceCheckDemoRoute (the TD-04 screen on its own)", () => {
  it("focuses the instructions and starts the camera check on its own", async () => {
    const { ports, probe } = fakePorts();
    renderRoute(ports);
    const heading = screen.getByRole("heading", { level: 1, name: testDay.devices.title });
    expect(heading).toHaveFocus();
    expect(heading).toHaveAccessibleDescription(`${testDay.checkIn.msg12} ${t.intro}`);
    expect(announcements).not.toHaveBeenCalled();
    await waitFor(() => expect(probe).toHaveBeenCalledWith("c1", { gesture: true }));
  });

  it("shows camera and speakers together, asks once, and finishes on one answer", async () => {
    const { ports, playTone } = fakePorts();
    const { container } = renderRoute(ports);
    await waitFor(() => expect(playTone).toHaveBeenCalledWith("o1"));
    // The camera result and the question are one message, so neither cuts the other off.
    expect(announcements).toHaveBeenCalledExactlyOnceWith(`${t.cameraResult(true, undefined)} ${t.soundQuestion("Out 1")}`, { assertive: false });
    expect(row(t.ui.camera.label).getByText(t.ui.status.working)).toBeInTheDocument();
    expect(row(t.ui.speaker.label).getByText(t.ui.speaker.question("Out 1"))).toBeInTheDocument();
    await expectNoAxeViolations(container);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(t.ui.actions.heard) }));
    expect(await screen.findByText("WAITING SCREEN")).toBeInTheDocument();
  });

  it("says once that hand input is unavailable along with the camera result", async () => {
    renderRoute(fakePorts({ probe: () => ({ ok: true, gestureAvailable: false }) }).ports);
    await waitFor(() => expect(announcements).toHaveBeenCalled());
    expect(announcements.mock.calls[0]![0]).toContain(`${t.cameraOk} ${t.handNotDetected}`);
    expect(row(t.ui.camera.label).getByText(t.ui.camera.inputKeyboard)).toBeInTheDocument();
  });

  it("keeps a camera problem on the same screen: retry with Ctrl+Enter, or continue without a camera", async () => {
    const { ports, probe } = fakePorts({ probe: () => ({ ok: false, reason: "no-person" }) });
    const { container } = renderRoute(ports);
    expect(await row(t.ui.camera.label).findByText(t.ui.camera.problem("no-person", 1))).toBeInTheDocument();
    expect(announcements).toHaveBeenCalledWith(expect.stringContaining(t.cameraError("no-person")), { assertive: true });
    await expectNoAxeViolations(container);
    // The sound question still comes, but answering cannot finish the check while the camera has a problem.
    expect(screen.getByRole("button", { name: new RegExp(t.ui.actions.retryCamera) })).toBeInTheDocument();
    ctrl("Enter");
    await waitFor(() => expect(probe).toHaveBeenCalledTimes(2));
    expect(await row(t.ui.camera.label).findByText(t.ui.camera.problem("no-person", 2))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.ui.camera.continueWithout }));
    expect(row(t.ui.camera.label).getByText(t.ui.camera.skipped)).toBeInTheDocument();
    ctrl("Enter");
    expect(await screen.findByText("WAITING SCREEN")).toBeInTheDocument();
  });

  it("shows the live picture of the camera that passed and stops it on leaving", async () => {
    const stop = vi.fn();
    const openPreview = vi.fn(async () => ({ getTracks: () => [{ stop }] }) as unknown as MediaStream);
    const { unmount } = renderRoute(fakePorts({ openPreview }).ports);
    await waitFor(() => expect(openPreview).toHaveBeenCalledWith("c1"));
    expect(stop).not.toHaveBeenCalled();
    unmount();
    expect(stop).toHaveBeenCalledOnce();
  });

  it("listens for the student's name after the camera, then plays the sound", async () => {
    const { ports, playTone, speak, listening } = fakePorts({ mic: true });
    renderRoute(ports);
    await waitFor(() => expect(listening()).toBe(true));
    expect(announcements).toHaveBeenLastCalledWith(`${t.cameraResult(true, undefined)} ${t.sayName}`, { assertive: false });
    expect(row(t.ui.mic.label).getByText(t.ui.mic.listening)).toBeInTheDocument();
    expect(playTone).not.toHaveBeenCalled();
    speak();
    await waitFor(() => expect(playTone).toHaveBeenCalledOnce());
    expect(announcements).toHaveBeenLastCalledWith(`${t.micOk} ${t.soundQuestion("Out 1")}`, { assertive: false });
    expect(row(t.ui.mic.label).getByText(t.ui.mic.ok)).toBeInTheDocument();
  });

  it("plays the sound anyway when no voice is heard, and keeps listening", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { ports, playTone, listening } = fakePorts({ mic: true });
    renderRoute(ports);
    await waitFor(() => expect(listening()).toBe(true));
    await act(async () => { await vi.advanceTimersByTimeAsync(MIC_WAIT_MS); });
    expect(playTone).toHaveBeenCalledOnce();
    expect(announcements).toHaveBeenLastCalledWith(`${t.micQuiet} ${t.soundQuestion("Out 1")}`, { assertive: false });
    expect(row(t.ui.mic.label).getByText(t.ui.mic.quiet)).toBeInTheDocument();
    expect(listening()).toBe(true);
  });

  it("plays on the next output when the sound is not heard, and says when every output was tried", async () => {
    const { ports, playTone } = fakePorts({ outputs: [{ deviceId: "o1", label: "Out 1" }, { deviceId: "o2", label: "Out 2" }] });
    renderRoute(ports);
    await waitFor(() => expect(playTone).toHaveBeenCalledWith("o1"));
    ctrl("2");
    await waitFor(() => expect(playTone).toHaveBeenLastCalledWith("o2"));
    expect(announcements).toHaveBeenLastCalledWith(t.soundQuestion("Out 2"), { assertive: false });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(t.ui.speaker.notHeard) }));
    await waitFor(() => expect(playTone).toHaveBeenLastCalledWith("o1"));
    expect(announcements).toHaveBeenLastCalledWith(`${t.allOutputsTried(2)} ${t.soundQuestion("Out 1")}`, { assertive: false });
    expect(row(t.ui.speaker.label).getByText(t.ui.speaker.allTried)).toBeInTheDocument();
    ctrl("3");
    expect(playTone).toHaveBeenCalledTimes(4);
  });

  it("cannot finish without an audio output, and looks again on Ctrl+Enter", async () => {
    const outputs: Device[] = [];
    const { ports, playTone } = fakePorts({ outputs });
    renderRoute(ports);
    expect(await row(t.ui.speaker.label).findByText(t.ui.speaker.none)).toBeInTheDocument();
    outputs.push({ deviceId: "o9", label: "Headset" });
    ctrl("Enter");
    await waitFor(() => expect(playTone).toHaveBeenCalledWith("o9"));
    expect(screen.queryByText("WAITING SCREEN")).toBeNull();
  });

  it("repeats where the check stands with Ctrl+5", async () => {
    const { ports, playTone } = fakePorts();
    renderRoute(ports);
    await waitFor(() => expect(playTone).toHaveBeenCalled());
    ctrl("5");
    expect(announcements).toHaveBeenLastCalledWith(`${t.cameraResult(true, undefined)} ${t.soundQuestion("Out 1")}`);
  });
});
