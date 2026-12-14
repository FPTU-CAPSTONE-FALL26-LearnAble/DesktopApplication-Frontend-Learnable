/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Input } from "../input";
import { Label } from "../label";
import { Textarea } from "../textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../select";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";

// The exam size must hold body text at every width and keep a 44px target that
// grows with --text-scale; these are the classes that guarantee it.
const SCALED_TARGET = "h-[calc(2.75rem*var(--text-scale))]";

describe("exam-size form fields", () => {
  it("keeps exam inputs at body text size, scaled height, on a card fill", () => {
    render(
      <>
        <Label htmlFor="answer" size="exam">Answer</Label>
        <Input id="answer" size="exam" />
      </>,
    );
    const input = screen.getByLabelText("Answer");
    expect(input).toHaveAttribute("data-size", "exam");
    expect(input.className).toContain(SCALED_TARGET);
    expect(input.className).toContain("bg-card");
    expect(input.className).not.toContain("md:text-sm");
    expect(input.className).not.toMatch(/(^| )h-9( |$)/);
  });

  it("leaves default inputs and labels unchanged", () => {
    render(
      <>
        <Label htmlFor="name">Name</Label>
        <Input id="name" />
      </>,
    );
    const input = screen.getByLabelText("Name");
    expect(input.className).toContain("h-9");
    expect(input.className).toContain("md:text-sm");
    const label = screen.getByText("Name");
    // tailwind-merge drops leading-* when a later text-* size follows, so both must survive.
    expect(label.className).toContain("text-sm");
    expect(label.className).toContain("leading-none");
  });

  it("gives exam labels body text size", () => {
    render(<Label size="exam">Response</Label>);
    const label = screen.getByText("Response");
    expect(label.className).toContain("text-base");
    expect(label.className).not.toContain("text-sm");
  });

  it("keeps exam textareas at body text size with relaxed leading", () => {
    render(<Textarea aria-label="Essay" size="exam" />);
    const textarea = screen.getByLabelText("Essay");
    expect(textarea.className).toContain("leading-relaxed");
    expect(textarea.className).toContain("bg-card");
    expect(textarea.className).not.toContain("md:text-sm");
  });

  it("gives exam select triggers a scaled 44px target that the default height cannot override", () => {
    render(
      <Select>
        <SelectTrigger aria-label="Choice" size="exam">
          <SelectValue placeholder="Choose" />
        </SelectTrigger>
        <SelectContent size="exam">
          <SelectItem value="a">A</SelectItem>
        </SelectContent>
      </Select>,
    );
    const trigger = screen.getByRole("combobox", { name: "Choice" });
    expect(trigger).toHaveAttribute("data-size", "exam");
    expect(trigger.className).toContain(SCALED_TARGET);
    expect(trigger.className).toContain("text-base");
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <div>
        <Label htmlFor="exam-entry" size="exam">Enter a number</Label>
        <Input id="exam-entry" size="exam" />
        <Label htmlFor="exam-essay" size="exam">Write your response</Label>
        <Textarea id="exam-essay" size="exam" />
      </div>,
    );
    await expectNoAxeViolations(container);
  });
});
