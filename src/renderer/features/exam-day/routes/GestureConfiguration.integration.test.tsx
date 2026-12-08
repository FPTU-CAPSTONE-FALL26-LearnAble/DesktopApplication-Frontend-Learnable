import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { gestureProvider, gestureResponse, gestureWire } from "@/api/gestureProviderFixtures";
import type { Ports } from "@/features/device-check";
import type { RenewalOutcome } from "@shared/contracts/auth";
import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import { testDayStore } from "../store/testDayStore";
import { initialContext } from "../machine/types";
import { installGestureConfiguration, readLatestGestureConfiguration } from "../gestureSetup";
import { schedule } from "../machine/fixtures";

const controller = vi.hoisted(() => ({ devicesDone: vi.fn(async () => {}) }));
vi.mock("../runtime", () => ({ testDayController: controller, signOutAll: vi.fn(), readCameraRule: async () => "optional" }));
const announcements = vi.hoisted(() => vi.fn());
vi.mock("@/shared/a11y/announcer", () => ({ announce: announcements }));

const { DevicesRoute } = await import("./DevicesRoute");

const studentToken = gestureWire("configuration-enabled").authorization!.replace(/^Bearer /, "");
const ctrl = (key: string) => fireEvent.keyDown(window, { key, ctrlKey: true });
let probe: ReturnType<typeof vi.fn>;

function ports(): Ports {
  probe = vi.fn(async (_deviceId: string, options?: { gesture: boolean }) => ({ ok: true as const, gestureAvailable: options?.gesture !== false }));
  return {
    camera: { list: async () => [{ deviceId: "cam-1", label: "Cam" }], probe },
    audio: { list: async () => [{ deviceId: "out-1", label: "Speaker" }], playTone: async () => {}, stop: () => {} },
    announce: () => {},
  };
}

/** Replays the recorded gesture configuration read; any other request fails the test. */
function replay(read: Response | Error) {
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (!url.endsWith(gestureWire("configuration-enabled").path)) throw new Error(`Unexpected request ${url}`);
    expect(new Headers(init?.headers).get("Authorization")).toBe(`Bearer ${studentToken}`);
    if (read instanceof Error) throw read;
    return read;
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

/**
 * What sign-in does: read the university's configuration (the recorded response) and, when there is one, install it on
 * this computer as the update screen would. The device check then works from the installed settings and reads nothing.
 */
async function signIn(read: Response | Error) {
  replay(read);
  const latest = await readLatestGestureConfiguration();
  if (latest) installGestureConfiguration(latest);
  vi.stubGlobal("fetch", vi.fn(async (url: string) => { throw new Error(`The device check must not read ${url}`); }));
  return latest;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(gestureProvider.capturedAt);
  vi.stubGlobal("learnable", {
    readToken: vi.fn(async () => studentToken),
    writeToken: vi.fn(),
    clearToken: vi.fn(),
    renewToken: vi.fn(async (): Promise<RenewalOutcome> => ({ kind: "unreachable" })),
  });
  testDayStore.setState({ state: { step: "devices", context: { ...initialContext, enrollment: schedule("sch-1") } } });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Opens the device check; the camera is checked on its own, then the test sound asks for the one answer. */
async function checkCamera() {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><DevicesRoute ports={ports()} /></MemoryRouter></QueryClientProvider>);
  return screen.findByRole("button", { name: /Yes, I hear it/ });
}
async function finishCheck() {
  ctrl("Enter");
  await waitFor(() => expect(controller.devicesDone).toHaveBeenCalledOnce());
  return (controller.devicesDone.mock.calls[0] as unknown[])[0];
}
const cameraResults = () => within(screen.getByRole("region", { name: "Camera" }));
/** The camera result is said with the test-sound question that follows it, as one message: nothing in between. */
const question = "Test sound playing on Speaker.";

describe("Gesture configuration in the device check", () => {
  it("does not ask for gesture input when the university has disabled it", async () => {
    expect(await signIn(gestureResponse(gestureWire("configuration-disabled")))).toMatchObject({ version: 3, isEnabled: false });
    await checkCamera();
    expect(probe).toHaveBeenCalledWith("cam-1", { gesture: false });
    expect(cameraResults().queryByText("Hand gesture input")).not.toBeInTheDocument();
    expect(announcements).toHaveBeenCalledWith(expect.stringContaining(`Camera working. You are in the frame. ${question}`), { assertive: false });
    expect(announcements.mock.calls.flat().join(" ")).not.toMatch(/hand|gesture/i);
    const result = await finishCheck();
    expect(result).toMatchObject({ cameraOk: true, gestureAvailable: false, gestures: { enabled: false } });
    expect(screen.getByText("Keyboard. Your university has turned hand gestures off.")).toBeInTheDocument();
  });

  it("hands on the configured gesture settings, with nothing to report when every binding is usable", async () => {
    expect(await signIn(gestureResponse(gestureWire("configuration-enabled")))).toMatchObject({ version: 2 });
    await checkCamera();
    expect(probe).toHaveBeenCalledWith("cam-1", { gesture: true });
    // Two fingers is recognised and the player reads focused content, so neither is reported.
    expect(cameraResults().queryByText(/Two fingers|Thumb up/)).not.toBeInTheDocument();
    expect(announcements).toHaveBeenCalledWith(expect.stringContaining(`Camera working. You are in the frame. ${question}`), { assertive: false });
    // The open palm is remapped, two fingers go back and thumb up reads; the switched-off closed fist does nothing.
    const bindings = { OPEN_PALM: "optionB", TWO_FINGERS: "prev", THUMB_UP: "read" };
    expect(await finishCheck()).toMatchObject({
      gestureAvailable: true,
      gestures: { enabled: true, minScore: 0.9, holdMs: 400, cooldownMs: 1500, requireRelease: true, bindings },
    });
    expect((controller.devicesDone.mock.calls[0] as unknown as [{ gestures: { bindings: object } }])[0].gestures.bindings).toEqual(bindings);
    expect(controller.devicesDone).toHaveBeenCalledWith(expect.objectContaining({ gestureVersion: 2 }));
  });

  it("uses the built-in gesture settings and says so when none could be installed, without blocking entry", async () => {
    expect(await signIn(new TypeError("Failed to fetch"))).toBeNull();
    await checkCamera();
    const notice = "Your university's gesture settings could not be loaded, so the built-in gesture settings are in use. The keyboard works as usual.";
    expect(cameraResults().getByText(notice)).toBeInTheDocument();
    expect(announcements).toHaveBeenCalledWith(expect.stringMatching(/^Camera working\. You are in the frame\. Your university's gesture settings could not be loaded/), { assertive: false });
    expect(await finishCheck()).toMatchObject({ gestureAvailable: true, gestures: DEFAULT_GESTURE_SETTINGS });
  });

  it("uses the built-in gesture settings when the read is refused as expired", async () => {
    expect(await signIn(gestureResponse(gestureWire("configuration-expired")))).toBeNull();
    await checkCamera();
    expect(cameraResults().getByText(/could not be loaded/)).toBeInTheDocument();
    expect(await finishCheck()).toMatchObject({ gestures: DEFAULT_GESTURE_SETTINGS });
  });
});
