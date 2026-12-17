import { afterEach, beforeEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { questionReadingStore } from "@/features/a11y-profile";
import { examPlayer } from "@/strings";
import { ReadQuestionsAloudSetting } from "./ReadQuestionsAloudSetting";

const withScreenReader = (active: boolean) => {
  (window as { learnable?: unknown }).learnable = { examAudio: { screenReaderActive: async () => active } };
};
beforeEach(() => questionReadingStore.setState({ readOnOpen: null }));
afterEach(() => { cleanup(); delete (window as { learnable?: unknown }).learnable; });

it("is on while a screen reader is running and the student has not chosen", async () => {
  withScreenReader(true);
  render(<ReadQuestionsAloudSetting />);
  expect(await screen.findByRole("switch", { name: examPlayer.readOnOpen, checked: true })).toBeInTheDocument();
});

it("is off without a screen reader, and keeps the student's choice once they switch it", async () => {
  withScreenReader(false);
  render(<ReadQuestionsAloudSetting />);
  const toggle = await screen.findByRole("switch", { name: examPlayer.readOnOpen, checked: false });
  expect(toggle).toHaveAccessibleDescription(examPlayer.readOnOpenHint);
  await userEvent.click(toggle);
  expect(questionReadingStore.getState().readOnOpen).toBe(true);
  expect(toggle).toBeChecked();
});
