/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { LiveRegion } from "@/shared/a11y/LiveRegion";
import { ANNOUNCE_GAP_MS } from "@/shared/a11y/announcer";
import { SaveStatus } from "../SaveStatus";

it("keeps ordinary autosaves readable on demand without creating live announcements", async () => {
  const { container, rerender } = render(<><LiveRegion /><SaveStatus state="saving" /></>);
  expect(screen.getByText("Saving")).toBeVisible();
  rerender(<><LiveRegion /><SaveStatus state="saved" /></>);
  expect(screen.getByText("Saved")).toBeVisible();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  await new Promise(resolve => setTimeout(resolve, ANNOUNCE_GAP_MS + 50));
  expect(container.querySelector('[aria-live="polite"]')).toBeEmptyDOMElement();
});
