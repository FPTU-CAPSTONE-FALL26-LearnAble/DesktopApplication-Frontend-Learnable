import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { a11ySettingsStore, useReadableText } from "@/features/a11y-profile";
import { describeElement } from "@/lib/accessibility/describeElement";
import { AssessmentPlayer } from "@/shared/ui/patterns/exam/AssessmentPlayer";

afterEach(() => { cleanup(); a11ySettingsStore.setState({ readAloud: false }); });

function AppTextStops() { useReadableText(document.body); return null; }

it("lets Read aloud reach a question's text in the exam player, not only its controls", async () => {
  const user = userEvent.setup();
  render(<><AppTextStops /><AssessmentPlayer title="Biology" candidate={{ id: "C1", name: "Candidate" }} answers={{}} flagged={[]}
    questions={[{ id: "one", kind: "single", title: "Multiple choice", prompt: "Which organ pumps blood?", options: ["Heart", "Lung"] }]}
    navigation={{ questionId: "one", view: "question", filter: "all" }} onAnswerChange={vi.fn()} onToggleFlag={vi.fn()} /></>);
  act(() => a11ySettingsStore.setState({ readAloud: true }));
  const spoken: string[] = [];
  for (let i = 0; i < 25; i += 1) { await user.tab(); spoken.push(describeElement(document.activeElement as HTMLElement)); }
  expect(spoken.some((text) => text.includes("Which organ pumps blood?"))).toBe(true);
  expect(spoken.some((text) => text.includes("C1 - Candidate"))).toBe(true);
});
