import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { examPlayer } from "@/strings";
import { CameraRecordingBanner } from "./CameraRecordingBanner";

it("renders nothing when there is no camera notice", () => {
  const { container } = render(<CameraRecordingBanner notice={null} />);
  expect(container).toBeEmptyDOMElement();
});

it("shows the unavailable warning without an extra live region", () => {
  const { container } = render(<CameraRecordingBanner notice="unavailable" />);
  const banner = screen.getByRole("group", { name: "Attention" });
  expect(banner).toHaveTextContent(examPlayer.recording.unavailable);
  expect(container.querySelector('[role="alert"], [aria-live]')).toBeNull();
});

it("shows the permission-denied warning without an extra live region", () => {
  const { container } = render(<CameraRecordingBanner notice="denied" />);
  const banner = screen.getByRole("group", { name: "Attention" });
  expect(banner).toHaveTextContent(examPlayer.recording.denied);
  expect(container.querySelector('[role="alert"], [aria-live]')).toBeNull();
});

it("shows the recovered notice in the success banner", () => {
  const { container } = render(<CameraRecordingBanner notice="resumed" />);
  const banner = screen.getByRole("group", { name: "Done" });
  expect(banner).toHaveTextContent(examPlayer.recording.resumed);
  expect(container.querySelector('[role="alert"], [aria-live]')).toBeNull();
});
