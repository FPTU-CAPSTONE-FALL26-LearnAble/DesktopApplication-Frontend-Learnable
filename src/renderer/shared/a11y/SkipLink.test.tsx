/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SkipLink } from "./SkipLink";

it("moves focus to the page heading, not to the main landmark itself", async () => {
  render(<><SkipLink /><main id="main"><h1>Consent</h1><p>Body text</p></main></>);
  await userEvent.click(screen.getByRole("link"));
  expect(screen.getByRole("heading", { name: "Consent" })).toHaveFocus();
  expect(screen.getByRole("main")).not.toHaveAttribute("tabindex");
});

it("focuses main only when it has no heading", async () => {
  render(<><SkipLink /><main id="main"><p>Loading</p></main></>);
  await userEvent.click(screen.getByRole("link"));
  expect(screen.getByRole("main")).toHaveFocus();
});
