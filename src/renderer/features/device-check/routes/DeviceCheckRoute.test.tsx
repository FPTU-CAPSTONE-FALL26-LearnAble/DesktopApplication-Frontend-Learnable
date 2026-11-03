import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { DeviceCheckRoute } from "./DeviceCheckRoute";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";
import { deviceCheck as t } from "../strings";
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
    await screen.findByRole("button", { name: t.ui.camera.continue });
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

  it("bước hiện tại được đánh dấu aria-current, gợi ý phím nằm dưới thanh bước", async () => {
    renderRoute(fakePorts());
    const nav = screen.getByRole("navigation", { name: t.ui.stepsLabel });
    const hints = screen.getByRole("group", { name: t.ui.hints.label });
    expect(
      nav.compareDocumentPosition(hints) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    ctrl("Enter"); // → camera
    await waitFor(() =>
      expect(nav.querySelector('[aria-current="step"]')).toHaveTextContent(
        t.ui.steps.camera,
      ),
    );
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
