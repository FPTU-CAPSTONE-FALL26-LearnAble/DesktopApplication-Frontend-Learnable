import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { Clock } from "lucide-react";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";
import { testDay as t } from "../strings";
import { TestDayShell } from "./TestDayShell";
import { TestDayFooter } from "./TestDayFooter";
import { StatusBanner } from "./StatusBanner";
import { ExamDetails } from "./ExamDetails";

const ctrl = (key: string, shiftKey = false) =>
  fireEvent.keyDown(window, { key, ctrlKey: true, shiftKey });

function renderShell(opts: { disabled?: boolean; onPress?: () => void } = {}) {
  const onPress = opts.onPress ?? vi.fn();
  const utils = render(
    <TestDayShell
      step="checkIn"
      identity={{ name: "Student Name", studentId: "SE180291" }}
      camera={{ label: "No camera – keyboard input", warn: true }}
      footer={
        <TestDayFooter
          action={{
            label: opts.disabled ? "Waiting for check-in" : "Continue",
            onPress,
            disabled: opts.disabled,
            disabledIcon: <Clock aria-hidden />,
          }}
          secondary={<a href="#/dang-nhap">Log out</a>}
        />
      }
    >
      <h1>Wait for check-in</h1>
      <StatusBanner tone="info">You are not checked in yet.</StatusBanner>
      <ExamDetails
        code="PRO192"
        title="Final exam · Object-oriented programming"
        meta="Today · 09:30 » 11:00 · 90 minutes"
        items={[
          { label: "Room", value: "BE-301", mono: true },
          { label: "Seat", value: "14", mono: true },
        ]}
      />
    </TestDayShell>,
  );
  return { ...utils, onPress };
}

describe("StepTabs", () => {
  it("marks the current step and reads earlier steps as done", () => {
    renderShell();
    const nav = screen.getByRole("navigation", { name: t.stepsLabel });
    const items = within(nav).getAllByRole("listitem");
    expect(items).toHaveLength(5);

    expect(items[2]).toHaveAttribute("aria-current", "step");
    expect(items[2]).toHaveTextContent(t.steps.checkIn);
    expect(items[0]).toHaveTextContent(`${t.steps.signIn}, ${t.stepDone}`);
    expect(items[1]).toHaveTextContent(`${t.steps.confirmExam}, ${t.stepDone}`);
    expect(items[3]).not.toHaveTextContent(t.stepDone);
    expect(items[3]).not.toHaveAttribute("aria-current");
  });
});

describe("TestDayShell", () => {
  it("shows the identity strip and the camera warning", () => {
    renderShell();
    expect(screen.getByText("SE180291")).toBeInTheDocument();
    expect(screen.getByText(t.identity.connected)).toBeInTheDocument();
    expect(screen.getByText("No camera – keyboard input")).toBeInTheDocument();
  });

  it("puts the step action before Log out, with no status line", () => {
    renderShell();
    const action = screen.getByRole("button", { name: /Continue/ });
    const logOut = screen.getByRole("link", { name: "Log out" });
    expect(
      action.compareDocumentPosition(logOut) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByText("This step finishes by itself.")).toBeNull();
  });

  it("hides the identity strip before sign-in", () => {
    render(
      <TestDayShell
        step="signIn"
        footer={
          <TestDayFooter action={{ label: "Sign in", onPress: () => {} }} />
        }
      >
        <h1>Sign in</h1>
      </TestDayShell>,
    );
    expect(screen.queryByText(t.identity.connected)).toBeNull();
  });

  it("has no axe violations", async () => {
    const { container } = renderShell();
    await expectNoAxeViolations(container);
  });

  it("has no axe violations with the action disabled", async () => {
    const { container } = renderShell({ disabled: true });
    await expectNoAxeViolations(container);
  });
});

describe("TestDayFooter", () => {
  it("disables click and Ctrl+Enter during loading and reenables them afterwards", () => {
    const onPress = vi.fn();
    const { rerender } = render(<TestDayFooter loading action={{ label: "Continue", onPress }} />);
    const button = screen.getByRole("button", { name: "Continue" });
    expect(button).toBeDisabled(); expect(button).toHaveAttribute("aria-busy", "true");
    fireEvent.click(button); ctrl("Enter");
    expect(onPress).not.toHaveBeenCalled();
    rerender(<TestDayFooter action={{ label: "Continue", onPress }} />);
    expect(button).not.toBeDisabled(); expect(button).not.toHaveAttribute("aria-busy");
    ctrl("Enter"); expect(onPress).toHaveBeenCalledOnce();
  });

  it("Ctrl+Enter presses the primary action", () => {
    const { onPress } = renderShell();
    ctrl("Enter");
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("clicking the button presses the primary action", () => {
    const { onPress } = renderShell();
    fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("natively disables waiting actions and suppresses their shortcuts", () => {
    const { onPress } = renderShell({ disabled: true });
    const button = screen.getByRole("button", { name: "Waiting for check-in" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toBeDisabled();
    button.focus();
    expect(button).not.toHaveFocus();

    ctrl("Enter");
    fireEvent.click(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("ignores Ctrl+Shift+Enter (that is hand-in, not the step action)", () => {
    const { onPress } = renderShell();
    ctrl("Enter", true);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("shows the Ctrl+Enter shortcut only when the action is available", () => {
    const { unmount } = renderShell();
    expect(screen.getByRole("button", { name: /Continue/ })).toHaveTextContent(
      t.footer.primaryKeys,
    );
    unmount();
    renderShell({ disabled: true });
    expect(
      screen.getByRole("button", { name: "Waiting for check-in" }),
    ).not.toHaveTextContent(t.footer.primaryKeys);
  });
});
