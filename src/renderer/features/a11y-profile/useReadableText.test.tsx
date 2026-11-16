import { useRef } from "react";
import { afterEach, expect, it } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { a11ySettingsStore } from "./store/a11ySettings";
import { useReadableText } from "./useReadableText";

afterEach(() => { cleanup(); a11ySettingsStore.setState({ readAloud: false }); });

function Screen({ extra = false }: { extra?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useReadableText(ref);
  return <div ref={ref}>
    <h1 tabIndex={-1}>Confirm exam</h1>
    <p>Check the details below.</p>
    <div data-readable><dt>Room</dt><dd>BE-301</dd></div>
    <p>Before the button <button type="button">Confirm</button></p>
    <p className="sr-only">Hidden note</p>
    <p aria-hidden="true">Decoration</p>
    <ul><li><p>Nested once</p></li></ul>
    <div><span>Plain span</span><div><span aria-hidden="true">x</span></div></div>
    {extra ? <p>Added later</p> : null}
  </div>;
}

it("makes visible text reachable by Tab only while Read aloud is on, and gives every tabindex back", async () => {
  const user = userEvent.setup();
  const view = render(<Screen />);
  await user.tab();
  expect(screen.getByRole("button", { name: "Confirm" })).toHaveFocus();

  act(() => a11ySettingsStore.setState({ readAloud: true }));
  const order: string[] = [];
  (document.activeElement as HTMLElement).blur();
  for (let i = 0; i < 6; i += 1) { await user.tab(); order.push(document.activeElement?.textContent ?? ""); }
  expect(order).toEqual(["Confirm exam", "Check the details below.", "RoomBE-301", "Confirm", "Nested once", "Plain span"]);
  expect(screen.getByText("Hidden note")).not.toHaveAttribute("tabindex");
  expect(screen.getByText("Decoration")).not.toHaveAttribute("tabindex");

  view.rerender(<Screen extra />);
  await act(async () => {});
  expect(screen.getByText("Added later")).toHaveAttribute("tabindex", "0");

  act(() => a11ySettingsStore.setState({ readAloud: false }));
  expect(screen.getByRole("heading", { name: "Confirm exam" })).toHaveAttribute("tabindex", "-1");
  expect(screen.getByText("Check the details below.")).not.toHaveAttribute("tabindex");
  expect(document.querySelector("[data-read-aloud-stop]")).toBeNull();
});
