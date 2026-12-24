/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { afterEach, beforeEach, describe, expect, it, vi as vitestMock } from "vitest";
import { render } from "@testing-library/react";
import { LiveRegion } from "@/shared/a11y/LiveRegion";
import { ANNOUNCE_GAP_MS, announce } from "@/shared/a11y/announcer";

const setup = () => {
  const { container, unmount } = render(<LiveRegion />);
  const region = (politeness: "polite" | "assertive") =>
    container.querySelector<HTMLElement>(`[aria-live="${politeness}"]`)!;
  return { region, unmount };
};

describe("announcer", () => {
  beforeEach(() => {
    vitestMock.useFakeTimers();
  });
  afterEach(() => {
    vitestMock.useRealTimers();
  });

  it.each([
    ["polite", false],
    ["assertive", true],
  ] as const)("writes a %s message into its own region only", (politeness, assertive) => {
    const { region } = setup();
    announce("Đã lưu", { assertive });
    vitestMock.advanceTimersByTime(ANNOUNCE_GAP_MS);
    expect(region(politeness)).toHaveTextContent("Đã lưu");
    expect(region(assertive ? "polite" : "assertive")).toBeEmptyDOMElement();
  });

  it.each([
    ["polite", false],
    ["assertive", true],
  ] as const)("keeps the %s region empty for the whole gap before the same words return", (politeness, assertive) => {
    const { region } = setup();
    announce("Đã lưu", { assertive });
    vitestMock.advanceTimersByTime(ANNOUNCE_GAP_MS);

    announce("Đã lưu", { assertive });
    expect(region(politeness)).toBeEmptyDOMElement();
    vitestMock.advanceTimersByTime(ANNOUNCE_GAP_MS - 1);
    expect(region(politeness)).toBeEmptyDOMElement();
    vitestMock.advanceTimersByTime(1);
    expect(region(politeness)).toHaveTextContent("Đã lưu");
  });

  it("writes only the last of several quick messages, a full gap after it", () => {
    const { region } = setup();
    const written: string[] = [];
    const node = region("polite");
    const setText = Object.getOwnPropertyDescriptor(Node.prototype, "textContent")!;
    Object.defineProperty(node, "textContent", {
      get: () => setText.get!.call(node),
      set: (value: string) => {
        if (value) written.push(value);
        setText.set!.call(node, value);
      },
    });

    announce("One");
    vitestMock.advanceTimersByTime(ANNOUNCE_GAP_MS - 1);
    announce("Two");
    announce("Three");
    vitestMock.advanceTimersByTime(ANNOUNCE_GAP_MS - 1);
    expect(written).toEqual([]);
    vitestMock.advanceTimersByTime(ANNOUNCE_GAP_MS * 5);
    expect(written).toEqual(["Three"]);
  });

  it("does not let one politeness cancel the other", () => {
    const { region } = setup();
    announce("Đã lưu");
    announce("Mất kết nối", { assertive: true });
    vitestMock.advanceTimersByTime(ANNOUNCE_GAP_MS);
    expect(region("polite")).toHaveTextContent("Đã lưu");
    expect(region("assertive")).toHaveTextContent("Mất kết nối");
  });

  it("an empty message clears the region and drops the one still waiting", () => {
    const { region } = setup();
    announce("Đã lưu");
    announce("");
    vitestMock.advanceTimersByTime(ANNOUNCE_GAP_MS * 5);
    expect(region("polite")).toBeEmptyDOMElement();
  });

  it("drops the waiting message when the region goes away", () => {
    const { region, unmount } = setup();
    const node = region("polite");
    announce("Đã lưu");
    unmount();
    vitestMock.advanceTimersByTime(ANNOUNCE_GAP_MS * 5);
    expect(node).toBeEmptyDOMElement();
  });
});
