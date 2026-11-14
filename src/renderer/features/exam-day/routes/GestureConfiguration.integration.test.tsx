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
import { schedule } from "../machine/fixtures";

const controller = vi.hoisted(() => ({ devicesDone: vi.fn(async () => {}) }));
vi.mock("../runtime", () => ({ testDayController: controller, signOutAll: vi.fn() }));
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function checkCamera() {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><DevicesRoute ports={ports()} /></MemoryRouter></QueryClientProvider>);
  ctrl("Enter");
  return screen.findByRole("button", { name: /^Continue/ });
}
async function finishCheck() {
  ctrl("Enter");
  await screen.findByRole("button", { name: /Answer with/ });
  ctrl("1");
  await screen.findByRole("button", { name: /^Continue/ });
  ctrl("Enter");
  await waitFor(() => expect(controller.devicesDone).toHaveBeenCalledOnce());
  return (controller.devicesDone.mock.calls[0] as unknown[])[0];
}
const cameraResults = () => within(document.querySelector<HTMLElement>("dl[aria-label=\"Camera check results\"]")!);

describe("Gesture configuration in the device check", () => {
  it("does not ask for gesture input when the university has disabled it", async () => {
    replay(gestureResponse(gestureWire("configuration-disabled")));
    await checkCamera();
    expect(probe).toHaveBeenCalledWith("cam-1", { gesture: false });
    expect(cameraResults().queryByText("Hand gesture input")).not.toBeInTheDocument();
    expect(announcements).toHaveBeenCalledWith("Camera is working. One person detected. Press Ctrl+Enter to continue.");
    expect(announcements.mock.calls.flat().join(" ")).not.toMatch(/hand|gesture/i);
    const result = await finishCheck();
    expect(result).toMatchObject({ cameraOk: true, gestureAvailable: false, gestures: { enabled: false } });
    expect(screen.getByText("Keyboard — your university has turned hand gestures off")).toBeInTheDocument();
  });

  it("reports configured gestures the desktop cannot use and hands on the configured gesture settings", async () => {
    replay(gestureResponse(gestureWire("configuration-enabled")));
    await checkCamera();
    expect(probe).toHaveBeenCalledWith("cam-1", { gesture: true });
    const unsupportedGesture = "Two fingers is set to Previous item, but this computer cannot recognise that gesture. Use the keyboard for it.";
    const unsupportedAction = "Thumb up is set to Read focused content, which this exam player does not offer. Use the keyboard for it.";
    expect(cameraResults().getByText(unsupportedGesture)).toBeInTheDocument();
    expect(cameraResults().getByText(unsupportedAction)).toBeInTheDocument();
    // In the order the exam service lists the bindings.
    expect(announcements).toHaveBeenCalledWith(`Camera is working. One person detected. Press Ctrl+Enter to continue. ${unsupportedAction} ${unsupportedGesture}`);
    // The open palm is remapped; the switched-off closed fist and both unusable bindings trigger nothing.
    expect(await finishCheck()).toMatchObject({
      gestureAvailable: true,
      gestures: { enabled: true, minScore: 0.9, holdMs: 400, cooldownMs: 1500, requireRelease: true, bindings: { OPEN_PALM: "optionB" } },
    });
    expect((controller.devicesDone.mock.calls[0] as unknown as [{ gestures: { bindings: object } }])[0].gestures.bindings).toEqual({ OPEN_PALM: "optionB" });
  });

  it("uses the built-in gesture settings and says so when the configuration cannot be read, without blocking entry", async () => {
    replay(new TypeError("Failed to fetch"));
    await checkCamera();
    const notice = "Your university's gesture settings could not be loaded, so the built-in gesture settings are in use. The keyboard works as usual.";
    expect(cameraResults().getByText(notice)).toBeInTheDocument();
    expect(announcements).toHaveBeenCalledWith(`Camera is working. One person detected. Press Ctrl+Enter to continue. ${notice}`);
    expect(await finishCheck()).toMatchObject({ gestureAvailable: true, gestures: DEFAULT_GESTURE_SETTINGS });
  });

  it("uses the built-in gesture settings when the read is refused as expired", async () => {
    replay(gestureResponse(gestureWire("configuration-expired")));
    await checkCamera();
    expect(cameraResults().getByText(/could not be loaded/)).toBeInTheDocument();
    expect(await finishCheck()).toMatchObject({ gestures: DEFAULT_GESTURE_SETTINGS });
  });
});
