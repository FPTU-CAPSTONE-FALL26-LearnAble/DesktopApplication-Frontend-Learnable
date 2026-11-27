import { describe, expect, it, vi } from "vitest";
import { act, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { DeviceCheckRoute } from "./DeviceCheckRoute";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";
import { deviceCheck as t } from "@/strings";
import type { CameraProbeResult, Ports } from "../machine/types";

function fakePorts(over?: {
  cameras?: { deviceId: string; label: string }[];
  probe?: () => CameraProbeResult;
  outputs?: { deviceId: string; label: string }[];
  openPreview?: Ports["camera"]["openPreview"];
}): Ports {
  return {
    camera: {
      list: async () => over?.cameras ?? [{ deviceId: "c1", label: "Cam 1" }],
      probe: async () => over?.probe?.() ?? { ok: true, gestureAvailable: true },
      openPreview: over?.openPreview,
    },
    audio: {
      list: async () => over?.outputs ?? [{ deviceId: "o1", label: "Out 1" }],
      playTone: async () => {},
      stop: () => {},
    },
    announce: () => {},
  };
}

function renderRoute(ports: Ports) {
  return render(
    <MemoryRouter initialEntries={["/kiem-tra-thiet-bi"]}>
      <Routes>
        <Route
          path="/kiem-tra-thiet-bi"
          element={<DeviceCheckRoute ports={ports} doneTo="/cho-thi" />}
        />
        <Route path="/cho-thi" element={<div>WAITING SCREEN</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

const ctrl = (key: string) => fireEvent.keyDown(window, { key, ctrlKey: true });
const announcements = vi.hoisted(() => vi.fn());
vi.mock("@/shared/a11y/announcer", () => ({ announce: announcements }));

describe("DeviceCheckRoute", () => {
  it("focuses device entry instructions without a competing live announcement", () => {
    announcements.mockClear();
    renderRoute(fakePorts());
    expect(screen.getByRole("heading", { name: t.ui.intro.title })).toHaveFocus();
    expect(screen.getByRole("heading", { name: t.ui.intro.title })).toHaveAccessibleDescription(t.intro);
    expect(announcements).not.toHaveBeenCalled();
  });

  it("combines camera success and unavailable hand input into one message", async () => {
    renderRoute(fakePorts({ probe: () => ({ ok: true, gestureAvailable: false }) }));
    announcements.mockClear();
    ctrl("Enter");
    await screen.findByText(t.ui.camera.inFrame);
    expect(announcements).toHaveBeenCalledExactlyOnceWith(`${t.cameraOk} ${t.handNotDetected}`);
  });

  it("không có vi phạm axe ở màn intro", async () => {
    const { container } = renderRoute(fakePorts());
    expect(
      screen.getByRole("heading", { name: t.ui.intro.title }),
    ).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("đi hết luồng camera-ok → audio → heard → done → SCR-22", async () => {
    renderRoute(fakePorts());
    expect(screen.queryByText("WAITING SCREEN")).toBeNull();

    ctrl("Enter"); // intro → camera (quét) → cameraOk
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: t.ui.camera.continue }),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByText("WAITING SCREEN")).toBeNull();

    ctrl("Enter"); // cameraOk → audio
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: t.ui.audio.yes }),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByText("WAITING SCREEN")).toBeNull();

    ctrl("1"); // heard → done
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: t.ui.done.goNow }),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByText("WAITING SCREEN")).toBeNull(); // chưa điều hướng

    ctrl("Enter"); // done → SCR-22
    await waitFor(() =>
      expect(screen.getByText("WAITING SCREEN")).toBeInTheDocument(),
    );
  });

  it("KHÔNG thể sang SCR-22 khi chưa đạt (Ctrl+1 ở intro không làm gì)", async () => {
    renderRoute(fakePorts());
    ctrl("1"); // heard ở intro → bị bỏ qua
    await Promise.resolve();
    expect(screen.queryByText("WAITING SCREEN")).toBeNull();
    expect(
      screen.getByRole("button", { name: t.ui.intro.start }),
    ).toBeInTheDocument();
  });

  it("không có vi phạm axe ở màn loa và màn hoàn tất", async () => {
    const { container } = renderRoute(fakePorts());
    ctrl("Enter"); // → cameraOk
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: t.ui.camera.continue }),
      ).toBeEnabled(),
    );
    ctrl("Enter"); // → audio
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: t.ui.audio.yes }),
      ).toBeInTheDocument(),
    );
    await expectNoAxeViolations(container);

    ctrl("1"); // → done
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: t.ui.done.goNow }),
      ).toBeInTheDocument(),
    );
    await expectNoAxeViolations(container);
  });

  it("marks the current step in the progress list and says which steps are done", async () => {
    renderRoute(fakePorts());
    const progress = screen.getByRole("list", { name: t.ui.progressLabel });
    expect(progress.querySelector('[aria-current="step"]')).toHaveTextContent(t.ui.steps.camera);

    ctrl("Enter"); // → cameraOk
    await screen.findByText(t.ui.camera.inFrame);
    ctrl("Enter"); // → audio
    await screen.findByRole("heading", { name: t.ui.audio.title });
    expect(progress.querySelector('[aria-current="step"]')).toHaveTextContent(t.ui.steps.speakers);
    expect(within(progress).getByText(`, ${t.ui.stepDone}`)).toBeInTheDocument();
  });

  it("asks whether the sound was heard, naming the output, after the test sound has played", async () => {
    const events: string[] = [];
    const said = vi.fn((message: string) => { events.push(`said: ${message}`); });
    const base = fakePorts({ outputs: [{ deviceId: "o1", label: "Headphones" }, { deviceId: "o2", label: "Speakers" }] });
    const playTestSound = vi.fn(async (deviceId: string) => { events.push(`sound: ${deviceId}`); });
    renderRoute({ ...base, audio: { ...base.audio, playTestSound }, announce: said });
    ctrl("Enter");
    await screen.findByText(t.ui.camera.inFrame);
    ctrl("Enter"); // → audio
    await waitFor(() => expect(said).toHaveBeenLastCalledWith(t.audioQuestion("Headphones")), { timeout: 3000 });
    // The step heading is read first, then the sound, then the question: never spoken over the sound.
    expect(events.slice(-2)).toEqual(["sound: o1", `said: ${t.audioQuestion("Headphones")}`]);
    ctrl("2"); // not heard → next output
    await waitFor(() => expect(said).toHaveBeenLastCalledWith(t.audioQuestion("Speakers")), { timeout: 3000 });
    expect(events.slice(-2)).toEqual(["sound: o2", `said: ${t.audioQuestion("Speakers")}`]);
    expect(said.mock.calls.flat().join(" ")).not.toMatch(/\d of \d/);
  });

  it("on the speaker step Ctrl+5 only repeats the question and Ctrl+3 plays the sound again", async () => {
    const playTone = vi.fn(async () => {});
    const base = fakePorts();
    renderRoute({ ...base, audio: { ...base.audio, playTone } });
    ctrl("Enter");
    await screen.findByText(t.ui.camera.inFrame);
    ctrl("Enter"); // → audio, plays once after the heading is read
    await waitFor(() => expect(playTone).toHaveBeenCalledTimes(1), { timeout: 3000 });
    announcements.mockClear();
    ctrl("5");
    expect(announcements).toHaveBeenCalledWith(t.audioQuestion("Out 1"));
    await Promise.resolve();
    expect(playTone).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /Play again/ })).toHaveAttribute("aria-keyshortcuts", "Control+3");
    ctrl("3");
    await waitFor(() => expect(playTone).toHaveBeenCalledTimes(2));
  });

  it("moves focus to each new step's heading", async () => {
    renderRoute(fakePorts());
    ctrl("Enter"); // → camera
    await waitFor(() => expect(screen.getByRole("heading", { name: t.ui.camera.title })).toHaveFocus());
    await screen.findByText(t.ui.camera.inFrame);
    ctrl("Enter"); // → audio
    await waitFor(() => expect(screen.getByRole("heading", { name: t.ui.audio.title })).toHaveFocus());
  });

  it("changes the camera with Ctrl+4 and offers the button only when there is another camera", async () => {
    const cameras = [{ deviceId: "c1", label: "Cam 1" }, { deviceId: "c2", label: "Cam 2" }];
    renderRoute(fakePorts({ cameras }));
    ctrl("Enter");
    await screen.findByText(t.ui.camera.inFrame);
    expect(screen.getByRole("button", { name: /Change camera/ })).toHaveAttribute("aria-keyshortcuts", "Control+4");
    ctrl("4");
    await screen.findByText("Cam 2");
  });

  it("waits on the ready step until the student continues: no countdown and nothing to stop", async () => {
    renderRoute(fakePorts());
    ctrl("Enter");
    await screen.findByText(t.ui.camera.inFrame);
    ctrl("Enter");
    await screen.findByRole("heading", { name: t.ui.audio.title });
    announcements.mockClear();
    ctrl("1");
    await screen.findByRole("heading", { name: t.ui.done.title });
    expect(announcements).toHaveBeenCalledWith(t.done);
    expect(screen.queryByRole("button", { name: /Stop timer/ })).toBeNull();
    vi.useFakeTimers();
    try {
      act(() => { vi.advanceTimersByTime(30_000); });
      expect(screen.queryByText("WAITING SCREEN")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
    ctrl("Enter");
    expect(await screen.findByText("WAITING SCREEN")).toBeInTheDocument();
  });

  it("camera lỗi → hiện lý do, vẫn ở device check", async () => {
    renderRoute(
      fakePorts({ probe: () => ({ ok: false, reason: "no-person" }) }),
    );
    ctrl("Enter"); // intro → camera → cameraError
    await waitFor(() =>
      expect(
        screen.getByText(t.cameraReason("no-person")),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByText("WAITING SCREEN")).toBeNull();
    expect(
      screen.getByRole("button", { name: t.ui.cameraError.tryAgain }),
    ).toBeInTheDocument();
  });

  it("cameraOk mở hình trực tiếp của camera đạt và dừng track khi rời màn", async () => {
    const stop = vi.fn();
    const openPreview = vi.fn(
      async () => ({ getTracks: () => [{ stop }] }) as unknown as MediaStream,
    );
    renderRoute(fakePorts({ openPreview }));

    ctrl("Enter"); // → cameraOk
    await waitFor(() => expect(openPreview).toHaveBeenCalledWith("c1"));
    expect(stop).not.toHaveBeenCalled();

    ctrl("Enter"); // → audio: camera không được giữ sang màn sau
    await waitFor(() => expect(stop).toHaveBeenCalledTimes(1));
  });

  it("không có vi phạm axe ở màn lỗi camera", async () => {
    const { container } = renderRoute(
      fakePorts({ probe: () => ({ ok: false, reason: "no-image" }) }),
    );
    ctrl("Enter");
    await waitFor(() =>
      expect(
        screen.getByText(t.ui.cameraError.noImageCaption["no-image"]),
      ).toBeInTheDocument(),
    );
    await expectNoAxeViolations(container);
  });
});
