import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { BlockedResource, ResourceApi } from "@shared/contracts/resources";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";
import { BlockedResourceNotice } from "./BlockedResourceNotice";

afterEach(cleanup);
function setup() {
  let emit: (value: BlockedResource) => void = () => {};
  const off = vi.fn();
  const api = { open: vi.fn(), close: vi.fn(), onBlocked: (listener: (value: BlockedResource) => void) => { emit = listener; return off; } } as unknown as ResourceApi;
  return { api, off, emit: (value: BlockedResource) => act(() => emit(value)) };
}

it("renders nothing until something is blocked, then announces it accessibly without sensitive detail", async () => {
  const t = setup();
  const { container } = render(<BlockedResourceNotice api={t.api} />);
  expect(container).toBeEmptyDOMElement();
  t.emit({ id: 1, kind: "popup", label: "https://example.com/help" });
  expect(screen.getByRole("status")).toHaveTextContent("A new window was blocked");
  expect(screen.getByText("https://example.com/help")).toBeVisible();
  await expectNoAxeViolations(container);
  await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(container).toBeEmptyDOMElement();
});
it("announces a blocked app action without an address", () => {
  const t = setup();
  render(<BlockedResourceNotice api={t.api} />);
  t.emit({ id: 2, kind: "clipboard-paste", label: "" });
  expect(screen.getByRole("status")).toHaveTextContent("Pasting is not permitted");
  expect(screen.queryByText(/Blocked address/)).toBeNull();
});
it("unsubscribes on unmount", () => {
  const t = setup();
  render(<BlockedResourceNotice api={t.api} />).unmount();
  expect(t.off).toHaveBeenCalled();
});
