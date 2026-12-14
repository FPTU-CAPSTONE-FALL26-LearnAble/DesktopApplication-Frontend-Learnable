import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import type { PlayerNavigation } from "@/shared/ui/patterns/exam/assessment-player-types";
import { cues } from "@/lib/audio/cues";
import { navigationCue, saveCue, useActionCues } from "./useActionCues";

const ids = ["q1", "q2", "q3"];
const at = (view: PlayerNavigation["view"], questionId: string | null = null): PlayerNavigation => ({ view, questionId, filter: "all" });

describe("navigationCue", () => {
  it("rises going forward and falls going back", () => {
    expect(navigationCue(at("question", "q1"), at("question", "q2"), ids)).toBe("next");
    expect(navigationCue(at("question", "q3"), at("question", "q1"), ids)).toBe("previous");
    expect(navigationCue(at("contents"), at("question", "q1"), ids)).toBe("next");
    expect(navigationCue(at("question", "q3"), at("review"), ids)).toBe("next");
    expect(navigationCue(at("review"), at("question", "q3"), ids)).toBe("previous");
  });

  it("is silent when nothing moved", () => {
    expect(navigationCue(at("question", "q2"), { ...at("question", "q2"), filter: "flagged" } as PlayerNavigation, ids)).toBeNull();
  });
});

describe("saveCue", () => {
  it("confirms a save, and marks losing and regaining the connection", () => {
    expect(saveCue("saving", "saved")).toBe("saved");
    expect(saveCue("saved", "offline")).toBe("error");
    expect(saveCue("offline", "saving")).toBe("online");
    expect(saveCue("saving", "storage-error")).toBe("error");
  });

  it("is silent while the saved answers load", () => {
    expect(saveCue("hydrating", "saved")).toBeNull();
    expect(saveCue("saved", "saving")).toBeNull();
  });
});

describe("useActionCues", () => {
  afterEach(() => vi.restoreAllMocks());

  const base = {
    navigation: at("contents"), questionIds: ids, flagged: [] as string[], answersStatus: "saved" as const,
    submissionPhase: "editing" as const, audioOutputDeviceId: null,
  };

  it("plays nothing when the exam opens, then follows flags and submission", () => {
    const play = vi.spyOn(cues, "play");
    const { rerender } = renderHook(props => useActionCues(props), { initialProps: { ...base, flagged: ["q1"] } as Parameters<typeof useActionCues>[0] });
    expect(play).not.toHaveBeenCalled();

    rerender({ ...base, flagged: ["q1", "q2"] });
    expect(play).toHaveBeenLastCalledWith("flag");
    rerender({ ...base, flagged: ["q2"] });
    expect(play).toHaveBeenLastCalledWith("unflag");

    rerender({ ...base, flagged: ["q2"], submissionPhase: "submitting" });
    rerender({ ...base, flagged: ["q2"], submissionPhase: "submitted" });
    expect(play).toHaveBeenLastCalledWith("submitted");
  });

  it("does not play the submitted tone for an attempt that was already submitted", () => {
    const play = vi.spyOn(cues, "play");
    renderHook(() => useActionCues({ ...base, submissionPhase: "submitted" }));
    expect(play).not.toHaveBeenCalled();
  });
});
