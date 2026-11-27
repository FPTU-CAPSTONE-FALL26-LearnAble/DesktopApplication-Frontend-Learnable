import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { router } from "@/app/router";
import { DevNavBar, type DevNavRouter } from "./DevNavBar";
afterEach(() => vi.unstubAllEnvs());

type State = DevNavRouter["state"];
type Listener = Parameters<DevNavRouter["subscribe"]>[0];

/**
 * Data router thật không navigate được trong jsdom (AbortSignal của jsdom khác
 * của Request trong Node), nên test dùng router giả cùng bảng route thật.
 */
function fakeRouter(pathname = "/desktop-demos/home") {
  const listeners = new Set<Listener>();
  let state = {
    location: { pathname, search: "" },
    historyAction: "POP",
  } as unknown as State;
  const emit = (next: Partial<State>, idx: number) => {
    window.history.replaceState({ idx }, "");
    state = { ...state, ...next } as State;
    act(() => listeners.forEach((listener) => listener(state, {} as never)));
  };
  const nav = {
    routes: router.routes,
    get state() {
      return state;
    },
    subscribe: (listener: Listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    navigate: vi.fn(async () => {}),
  } as unknown as DevNavRouter & { navigate: ReturnType<typeof vi.fn> };
  return { nav, emit };
}

const at = (pathname: string, historyAction: string) =>
  ({ location: { pathname, search: "" }, historyAction }) as unknown as State;

describe("DevNavBar", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState({ idx: 0 }, "");
  });

  it("navigates to the route typed in the omnibox", async () => {
    const user = userEvent.setup();
    const { nav } = fakeRouter();
    render(<DevNavBar nav={nav} />);
    const omnibox = screen.getByRole("combobox", { name: /^Route/, hidden: true });
    expect(omnibox).toHaveValue("/desktop-demos/home");

    await user.clear(omnibox);
    await user.type(omnibox, "http://localhost:5173/#/cho-thi{Enter}");
    expect(nav.navigate).toHaveBeenCalledWith("/cho-thi");
  });

  it("follows the current route", () => {
    const { nav, emit } = fakeRouter();
    render(<DevNavBar nav={nav} />);
    emit(at("/thi-thu", "PUSH"), 1);
    expect(screen.getByRole("combobox", { name: /^Route/, hidden: true })).toHaveValue(
      "/thi-thu",
    );
  });

  it("enables back and forward from the history position", async () => {
    const user = userEvent.setup();
    const { nav, emit } = fakeRouter();
    render(<DevNavBar nav={nav} />);
    const back = screen.getByRole("button", { name: /^Back/, hidden: true });
    const forward = screen.getByRole("button", { name: /^Forward/, hidden: true });
    expect(back).toBeDisabled();
    expect(forward).toBeDisabled();

    emit(at("/thi-thu", "PUSH"), 1);
    expect(back).toBeEnabled();
    await user.click(back);
    expect(nav.navigate).toHaveBeenCalledWith(-1);

    emit(at("/desktop-demos/home", "POP"), 0);
    expect(forward).toBeEnabled();
    await user.click(forward);
    expect(nav.navigate).toHaveBeenCalledWith(1);
  });

  it("goes back and forward with Alt+arrows", async () => {
    const user = userEvent.setup();
    const { nav } = fakeRouter();
    render(<DevNavBar nav={nav} />);
    await user.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    expect(nav.navigate).toHaveBeenCalledWith(-1);
    await user.keyboard("{Alt>}{ArrowRight}{/Alt}");
    expect(nav.navigate).toHaveBeenCalledWith(1);
  });

  it("suggests the registered routes", () => {
    const { nav } = fakeRouter();
    const { container } = render(<DevNavBar nav={nav} />);
    const options = [...container.querySelectorAll("datalist option")].map(
      (option) => option.getAttribute("value"),
    );
    expect(options).toContain("/thi-thu");
    expect(options).toContain("/kiem-tra-thiet-bi");
  });

  it("keeps exam shortcuts from firing while typing a route", async () => {
    const user = userEvent.setup();
    const onWindowKey = vi.fn();
    window.addEventListener("keydown", onWindowKey);
    const { nav } = fakeRouter();
    render(<DevNavBar nav={nav} />);

    await user.click(screen.getByRole("combobox", { name: /^Route/, hidden: true }));
    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(onWindowKey).not.toHaveBeenCalled();
    window.removeEventListener("keydown", onWindowKey);
  });

  it("collapses and remembers it", async () => {
    const user = userEvent.setup();
    const { nav } = fakeRouter();
    const { unmount } = render(<DevNavBar nav={nav} />);
    await user.click(screen.getByRole("button", { name: "Hide dev navigation", hidden: true }));
    unmount();

    render(<DevNavBar nav={nav} />);
    expect(
      screen.getByTitle(/^Show dev navigation/),
    ).toBeInTheDocument();
  });

  it("is hidden from screen readers and Read aloud, with no Tab stops", () => {
    const { nav } = fakeRouter();
    const { container } = render(<DevNavBar nav={nav} />);
    const bar = container.querySelector("aside")!;
    expect(bar).toHaveAttribute("aria-hidden", "true");
    expect(bar.querySelector("[aria-label]")).toBeNull();
    for (const control of bar.querySelectorAll("button, input")) expect(control).toHaveAttribute("tabindex", "-1");
  });
});
