import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { AssessmentPlayerOptions } from "@/shared/ui/patterns/exam/AssessmentPlayerOptions";
import type { Problem } from "../session/gates";
import { ProblemDialog } from "./AttemptDialogs";

function PlayerOverlays({ problem }: { problem: Problem | null }) {
  return <>
    <AssessmentPlayerOptions open onOpenChange={() => {}} onContrastChange={() => {}} onTextScaleChange={() => {}} />
    <ProblemDialog problem={problem} />
  </>;
}

// Dialog and AlertDialog must share one copy of Radix's focus code. With two copies installed (see package-lock.json)
// Options and the alert each pull the focus back, and it stays in Options, behind the alert.
it("moves the focus to a problem that appears while Options is open, and keeps it there", async () => {
  const user = userEvent.setup();
  const onPress = vi.fn();
  const { rerender } = render(<PlayerOverlays problem={null} />);
  const options = await screen.findByRole("dialog");
  await waitFor(() => expect(options).toContainElement(document.activeElement as HTMLElement));

  rerender(<PlayerOverlays problem={{ title: "Answers not saved", message: "Try again.", actions: [{ label: "Retry", onPress }] }} />);
  const alert = await screen.findByRole("alertdialog", { name: "Answers not saved" });
  await waitFor(() => expect(alert).toHaveFocus());

  await user.tab();
  expect(screen.getByRole("button", { name: "Retry" })).toHaveFocus();
  await user.keyboard("{Enter}");
  expect(onPress).toHaveBeenCalledOnce();
});
