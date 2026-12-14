import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { AssessmentPlayerDemoRoute } from "./AssessmentPlayerDemoRoute";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";

const stopGesture = vi.hoisted(() => vi.fn());
const startGestureRecognition = vi.hoisted(() => vi.fn(async () => ({ stop: stopGesture })));
vi.mock("@/lib/gesture/recognizer", () => ({ startGestureRecognition }));

function renderPlayer() {
  return render(<MemoryRouter><AssessmentPlayerDemoRoute /></MemoryRouter>);
}

describe("AssessmentPlayerDemoRoute", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });
  it("starts at question 1 from the briefing and records a response", async () => {
    const user = userEvent.setup();
    renderPlayer();

    await user.click(screen.getByRole("button", { name: "Start question 1" }));
    expect(screen.getByRole("heading", { name: /single entry point for routing requests/i })).toBeInTheDocument();

    const response = screen.getByRole("radio", { name: "API Gateway" });
    await user.click(response);
    expect(response).toHaveAttribute("aria-checked", "true");
  });

  it("can flag a question and find it under Flagged on review", async () => {
    const user = userEvent.setup();
    renderPlayer();

    await user.click(screen.getByRole("button", { name: "Start question 1" }));
    await user.click(screen.getByRole("button", { name: "Flag" }));
    await user.click(screen.getByRole("button", { name: "Review and submit" }));

    const flaggedGroup = screen.getByRole("region", { name: "Flagged (1)" });
    expect(within(flaggedGroup).getByRole("button", { name: "Question 1, Multiple choice, Not attempted, Flagged" })).toBeInTheDocument();
    expect(within(flaggedGroup).getAllByRole("button")).toHaveLength(1);
  });

  it("shows the supporting image for the multiple-response question", async () => {
    const user = userEvent.setup();
    renderPlayer();

    await user.click(screen.getByRole("button", { name: "Question 2, not answered" }));
    expect(screen.getByRole("img", { name: "An 18th-century economist portrait" })).toBeInTheDocument();
  });

  it("opens the options as an overlay", async () => {
    const user = userEvent.setup();
    renderPlayer();

    await user.click(screen.getByRole("button", { name: "Open options" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Options" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Go to submission page/i })).toBeInTheDocument();
  });

  it("navigates from the question list through questions to review", async () => {
    const user = userEvent.setup();
    renderPlayer();

    const previous = screen.getByRole("button", {
      name: "Previous",
    });
    const next = screen.getByRole("button", { name: "Next" });

    expect(previous).toBeDisabled();
    await user.click(next);
    expect(screen.getByRole("heading", { name: /single entry point for routing requests/i })).toBeInTheDocument();

    await user.click(previous);
    expect(screen.getByRole("button", { name: "Start question 1" })).toBeInTheDocument();

    await user.click(next);
    await user.click(next);
    expect(screen.getByRole("heading", { name: /special about the year 1776/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Question 50/i }));
    expect(screen.getByRole("heading", { name: /Sample exam question 50/i })).toBeInTheDocument();

    await user.click(next);
    expect(screen.getByRole("heading", { name: "Review your answers" })).toBeInTheDocument();
    expect(next).toBeDisabled();

    await user.click(previous);
    expect(screen.getByRole("heading", { name: /Sample exam question 50/i })).toBeInTheDocument();
  });

  it("applies the selected text scale to the document root and cleans up on unmount", async () => {
    const user = userEvent.setup();
    const { unmount } = renderPlayer();

    expect(document.documentElement.style.getPropertyValue("--text-scale")).toBe("");

    await user.click(screen.getByRole("button", { name: "Open options" }));
    await user.click(screen.getByRole("button", { name: "Text size" }));

    const scale100 = screen.getByRole("radio", { name: "100%" });
    const scale150 = screen.getByRole("radio", { name: "150%" });
    const scale175 = screen.getByRole("radio", { name: "175%" });

    expect(scale100).toBeChecked();

    await user.click(scale150);
    expect(scale150).toBeChecked();
    expect(document.documentElement.style.getPropertyValue("--text-scale")).toBe("1.5");

    await user.click(scale175);
    expect(scale175).toBeChecked();
    expect(document.documentElement.style.getPropertyValue("--text-scale")).toBe("1.75");

    await user.click(scale100);
    expect(scale100).toBeChecked();
    expect(document.documentElement.style.getPropertyValue("--text-scale")).toBe("");

    await user.click(scale150);
    expect(document.documentElement.style.getPropertyValue("--text-scale")).toBe("1.5");

    unmount();
    expect(document.documentElement.style.getPropertyValue("--text-scale")).toBe("");
  });

  it("applies the selected contrast option to the document root and cleans up on unmount", async () => {
    const user = userEvent.setup();
    const { unmount } = renderPlayer();

    expect(document.documentElement).not.toHaveAttribute("data-contrast");

    await user.click(screen.getByRole("button", { name: "Open options" }));
    await user.click(screen.getByRole("button", { name: "Contrast" }));

    const defaultOption = screen.getByRole("radio", { name: "Light" });
    const darkOption = screen.getByRole("radio", { name: "Dark" });
    const yellowOption = screen.getByRole("radio", { name: "Yellow on black" });
    const whiteOption = screen.getByRole("radio", { name: "Black on white" });
    const root = document.documentElement;

    expect(defaultOption).toBeChecked();

    await user.click(darkOption);
    expect(darkOption).toBeChecked();
    expect(root).toHaveAttribute("data-contrast", "dark");
    expect(root).toHaveClass("dark");

    await user.click(yellowOption);
    expect(yellowOption).toBeChecked();
    expect(root).toHaveAttribute("data-contrast", "yellow");

    await user.click(whiteOption);
    expect(root).toHaveAttribute("data-contrast", "white");
    expect(root).not.toHaveClass("dark");

    await user.click(defaultOption);
    expect(defaultOption).toBeChecked();
    expect(root).not.toHaveAttribute("data-contrast");

    await user.click(darkOption);
    expect(root).toHaveAttribute("data-contrast", "dark");

    unmount();
    expect(root).not.toHaveAttribute("data-contrast");
    expect(root).not.toHaveClass("dark");
  });

  it("passes axe accessibility checks", async () => {
    const { container } = renderPlayer();
    await expectNoAxeViolations(container);
  });

  it("toggles hand gestures with the collapsible student webcam window and passes axe checks", async () => {
    const user = userEvent.setup();
    const { container } = renderPlayer();

    expect(screen.queryByRole("complementary", { name: "Hand gesture camera" })).toBeNull();

    await user.click(screen.getByRole("switch", { name: "Gesture input" }));
    expect(startGestureRecognition).toHaveBeenCalledOnce();
    expect(screen.getByRole("complementary", { name: "Hand gesture camera" })).toBeInTheDocument();
    await expectNoAxeViolations(container);

    await user.click(screen.getByRole("button", { name: "Hide camera preview" }));
    expect(screen.getByRole("button", { name: "Show camera preview" })).toBeInTheDocument();

    await user.click(screen.getByRole("switch", { name: "Gesture input" }));
    expect(stopGesture).toHaveBeenCalledOnce();
    expect(screen.queryByRole("complementary", { name: "Hand gesture camera" })).toBeNull();
  });

  it("shows the floating fallback alert when gesture startup fails, allows dismissing it, and opens controls help with F1", async () => {
    const user = userEvent.setup();
    startGestureRecognition.mockRejectedValueOnce(new Error("no camera"));
    const { container } = renderPlayer();

    await user.click(screen.getByRole("switch", { name: "Gesture input" }));
    const notice = await screen.findByRole("note");
    expect(notice).toHaveTextContent("Camera recognition is unavailable — use the keyboard");
    await expectNoAxeViolations(container);

    await user.click(screen.getByRole("button", { name: "Dismiss notice" }));
    expect(screen.queryByRole("note")).toBeNull();

    fireEvent.keyDown(document.activeElement ?? document.body, { code: "F1", key: "F1" });
    const dialog = await screen.findByRole("dialog", { name: "Keyboard and gestures" });
    expect(within(dialog).getByText(/Gesture input is switched off/i)).toBeVisible();
  });

  it("asks for confirmation before submitting from the review screen", async () => {
    const user = userEvent.setup();
    renderPlayer();

    await user.click(screen.getByRole("button", { name: "Review and submit" }));
    await user.click(screen.getAllByRole("button", { name: "Finish & submit" })[0]);
    expect(screen.getByRole("dialog", { name: "Submit this attempt?" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Continue exam" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Review your answers" })).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Finish & submit" })[0]);
    await user.click(screen.getByRole("button", { name: "Confirm submission" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Exam submitted" })).toBeInTheDocument();
    expect(screen.getByText("PRO192 - Final Exam")).toBeInTheDocument();
    expect(screen.getByText("[CANDIDATE NAME]")).toBeInTheDocument();
    expect(screen.queryByText("demo-receipt")).not.toBeInTheDocument();
  });
});
