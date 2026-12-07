import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { Clock } from "lucide-react";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";
import { testDay as t } from "@/strings";
import { TestDayShell } from "./TestDayShell";
import { TestDayFooter } from "./TestDayFooter";
import { StatusBanner } from "./StatusBanner";
import { ExamDetails } from "./ExamDetails";
import type { TestDayStep } from "./StepTabs";

const ctrl = (key: string, shiftKey = false) =>
  fireEvent.keyDown(window, { key, ctrlKey: true, shiftKey });

function renderShell(opts: { step?: TestDayStep; disabled?: boolean; onPress?: () => void } = {}) {
  const onPress = opts.onPress ?? vi.fn();
  const utils = render(
    <TestDayShell
      step={opts.step ?? "checkIn"}
      identity={{ name: "Student Name" }}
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
  it.each<{ step: TestDayStep; position: number }>([
    { step: "signIn", position: 1 },
    { step: "confirmExam", position: 2 },
    { step: "checkIn", position: 3 },
    { step: "devices", position: 4 },
    { step: "start", position: 5 },
  ])("shows numbered progress at $step and announces earlier stages as done", ({ step, position }) => {
    renderShell({ step });
    const nav = screen.getByRole("navigation", { name: t.stepsLabel });
    const items = within(within(nav).getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(5);
    const labels = ["Sign in", "Confirm exam", "Check-in", "Check device", "Exam entry"];
    items.forEach((item, index) => {
      expect(item).toHaveTextContent(labels[index]);
      if (index < position - 1) {
        expect(item).toHaveTextContent(`, ${t.stepDone}`);
        expect(within(item).queryByText(String(index + 1))).toBeNull();
      } else {
        expect(item).not.toHaveTextContent(t.stepDone);
        expect(within(item).getByText(String(index + 1))).toBeVisible();
      }
      if (index === position - 1) {
        expect(item).toHaveAttribute("aria-current", "step");
        expect(item).toHaveTextContent(`, ${t.stepCurrent}`);
      } else {
        expect(item).not.toHaveAttribute("aria-current");
        expect(item).not.toHaveTextContent(t.stepCurrent);
      }
    });
  });

  it("keeps progress passive and updates when the shell changes stage", () => {
    const shell = (step: TestDayStep) => (
      <TestDayShell step={step} footer={<TestDayFooter action={{ label: "Continue", onPress: vi.fn() }} />}>
        <h1>Exam preparation</h1>
      </TestDayShell>
    );
    const { rerender } = render(shell("signIn"));
    const nav = screen.getByRole("navigation", { name: t.stepsLabel });
    for (const role of ["button", "link", "tab"]) {
      expect(within(nav).queryByRole(role)).toBeNull();
    }
    expect(nav.querySelectorAll("[tabindex]")).toHaveLength(0);

    rerender(shell("start"));
    let items = within(nav).getAllByRole("listitem");
    expect(items[4]).toHaveAttribute("aria-current", "step");
    expect(within(nav).getAllByText(`, ${t.stepDone}`)).toHaveLength(4);

    rerender(shell("confirmExam"));
    items = within(nav).getAllByRole("listitem");
    expect(items[1]).toHaveAttribute("aria-current", "step");
    expect(within(nav).getAllByText(`, ${t.stepDone}`)).toHaveLength(1);
    expect(items[4]).not.toHaveAttribute("aria-current");
    expect(within(items[4]).getByText("5")).toBeVisible();
  });
});

describe("TestDayShell", () => {
  it("shows the identity strip and the camera warning", () => {
    renderShell();
    const strip = screen.getByRole("group", { name: t.identity.label });
    expect(strip).toHaveTextContent("Student Name");
    expect(strip).not.toHaveTextContent(t.identity.connected);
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
    expect(screen.queryByRole("group", { name: t.identity.label })).toBeNull();
  });

  it.each<TestDayStep>(["signIn", "checkIn", "start"])("has no axe violations at %s", async (step) => {
    const { container } = renderShell({ step });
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
