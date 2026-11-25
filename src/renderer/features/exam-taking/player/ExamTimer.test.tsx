import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { ExamTimer } from "./ExamTimer";

/** Text a screen reader can reach: everything not under aria-hidden, plus accessible-name attributes. */
function accessibleSnapshot(container: HTMLElement) {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) { parts.push(node.textContent ?? ""); return; }
    if (!(node instanceof HTMLElement) || node.getAttribute("aria-hidden") === "true") return;
    for (const attribute of ["aria-label", "aria-labelledby", "title"]) { const value = node.getAttribute(attribute); if (value) parts.push(`${attribute}=${value}`); }
    node.childNodes.forEach(walk);
  };
  walk(container);
  return parts.join("|");
}

it("does not change what assistive technology can read from second to second", () => {
  const { container, rerender } = render(<ExamTimer remainingMs={125_000} />);
  const before = accessibleSnapshot(container);
  rerender(<ExamTimer remainingMs={124_000} />);
  expect(accessibleSnapshot(container)).toBe(before);
  expect(before).toContain("3 minutes");
});

it("still shows the ticking clock visually and updates the spoken time each minute", () => {
  const { container, rerender } = render(<ExamTimer remainingMs={125_000} />);
  expect(container.textContent).toContain("02:05");
  rerender(<ExamTimer remainingMs={59_000} />);
  expect(container.textContent).toContain("00:59");
  expect(accessibleSnapshot(container)).toContain("1 minute");
});
