import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { onAnnounce } from "@/shared/a11y/announcer";
import { briefingSummary, receiptSummary, reviewSummary, SUMMARY_LINE, timeLeftLine } from "./screenSummary";
import { useSummaryKey, useTimeLeftKey } from "./useScreenKeys";

afterEach(cleanup);

it("says the time left in whole minutes, rounded up like the clock, and when time is up", () => {
  expect(timeLeftLine(33 * 60_000 + 10_000)).toBe("About 34 minutes left.");
  expect(timeLeftLine(60_000)).toBe("About 1 minute left.");
  expect(timeLeftLine(20_000)).toBe("Less than a minute left.");
  expect(timeLeftLine(0)).toBe("Time is up. Editing is closed.");
});

it("Ctrl+5 on the briefing: the exam, what is in it, the rules, the time left and the button that goes on", () => {
  expect(briefingSummary({
    title: "PRO192 Final", questionTitles: ["Multiple choice", "Multiple choice", "Coding"], remainingMs: 60 * 60_000,
  })).toBe("PRO192 Final. This exam has 3 questions: 2 multiple choice and 1 coding. "
    + "You can flag a question to come back to it, and change any answer until you submit. "
    + "About 60 minutes left. Next: the Start question 1 button.");
});

it("Ctrl+5 on Review: how many are answered, which are left and flagged, the time, and how to go on", () => {
  expect(reviewSummary({
    answered: [true, false, true, false, false, false], flagged: [false, false, true, false, false, false], remainingMs: 12 * 60_000,
  })).toBe("Review your answers. You have answered 2 of 6 questions. Not attempted: questions 2 and 4 to 6. "
    + "Flagged: question 3. About 12 minutes left. Tab to a question to open it, or go on to the Finish & submit button.");
});

it("Ctrl+5 on the receipt: submitted, then only the marked lines, in page order", () => {
  const { container } = render(<main>
    <dl><dt>Room</dt><dd>AL-R302</dd></dl>
    <p {...{ [SUMMARY_LINE]: "" }}>Question 7: Not applied.</p>
    <p>Question 2: Accepted by the server.</p>
    <div {...{ [SUMMARY_LINE]: "" }}><p>Stay at your seat.</p><p>Your lecturer will check you out.</p></div>
  </main>);
  expect(receiptSummary(container)).toBe("Exam submitted. Submission confirmed. Editing is closed. "
    + "Question 7: Not applied. Stay at your seat. Your lecturer will check you out.");
});

function Keys({ summary, remainingMs, enabled = true }: { summary: string; remainingMs: number; enabled?: boolean }) {
  useSummaryKey({ enabled, summary: () => summary });
  useTimeLeftKey({ enabled, remainingMs: () => remainingMs });
  return <button>focus</button>;
}

it("Ctrl+5 says the summary and Ctrl+T the time left, through the announcer", async () => {
  const heard: string[] = [];
  const stop = onAnnounce(message => heard.push(message));
  render(<Keys summary="Review your answers." remainingMs={5 * 60_000} />);
  await userEvent.keyboard("{Control>}5{/Control}");
  await userEvent.keyboard("{Control>}t{/Control}");
  expect(heard).toEqual(["Review your answers.", "About 5 minutes left."]);
  stop();
});

it("leaves a key the student's own shortcut already took (FR-52)", async () => {
  const heard = vi.fn();
  const stop = onAnnounce(heard);
  // The attempt's own shortcuts listen first and take a key they act on.
  const taken = (event: KeyboardEvent) => { if (event.ctrlKey) event.preventDefault(); };
  window.addEventListener("keydown", taken, true);
  render(<Keys summary="x" remainingMs={60_000} />);
  await userEvent.keyboard("{Control>}5{/Control}{Control>}t{/Control}");
  window.removeEventListener("keydown", taken, true);
  expect(heard).not.toHaveBeenCalled();
  stop();
});

it("does nothing while switched off", async () => {
  const heard = vi.fn();
  const stop = onAnnounce(heard);
  render(<Keys summary="x" remainingMs={1} enabled={false} />);
  await userEvent.keyboard("{Control>}5{/Control}{Control>}t{/Control}");
  expect(heard).not.toHaveBeenCalled();
  stop();
});
