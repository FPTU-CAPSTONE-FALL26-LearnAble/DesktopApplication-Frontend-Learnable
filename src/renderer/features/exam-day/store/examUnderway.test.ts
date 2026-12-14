import { afterEach, describe, expect, it, vi } from "vitest";
import { initialContext, initialState, type Step } from "../machine/types";
import { isExamUnderway, testDayStore, watchExamUnderway } from "./testDayStore";

const at = (step: Step) => ({ step, context: initialContext });

afterEach(() => testDayStore.setState({ state: initialState }));

describe("isExamUnderway", () => {
  it.each<Step>(["starting", "inExam"])("is true while %s (inExam also covers the submission receipt)", (step) => {
    expect(isExamUnderway(at(step))).toBe(true);
  });

  it.each<Step>(["loading", "signIn", "confirmExam", "waitCheckIn", "devices", "consent", "ready", "startError", "ended"])(
    "is false at %s",
    (step) => {
      expect(isExamUnderway(at(step))).toBe(false);
    },
  );
});

describe("watchExamUnderway", () => {
  it("reports now, then only when it changes", () => {
    const listener = vi.fn();
    const stop = watchExamUnderway(listener);
    expect(listener).toHaveBeenLastCalledWith(false);

    testDayStore.setState({ state: at("consent") });
    testDayStore.setState({ state: at("starting") });
    testDayStore.setState({ state: at("inExam") });
    testDayStore.setState({ state: at("ended") });
    stop();
    testDayStore.setState({ state: at("starting") });

    expect(listener.mock.calls).toEqual([[false], [true], [false]]);
  });
});
