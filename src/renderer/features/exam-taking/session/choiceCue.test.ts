import { expect, it, vi } from "vitest";
import { cues } from "@/lib/audio/cues";
import { changedChoice, playChoiceCue } from "./choiceCue";

const ids = ["a", "b", "c", "d"];

it("names the one option a change chose or unchose, by its place on screen", () => {
  expect(changedChoice(ids, undefined, "c")).toEqual({ position: 2, chosen: true });
  // Moving a single answer from A to D reports D chosen.
  expect(changedChoice(ids, "a", "d")).toEqual({ position: 3, chosen: true });
  expect(changedChoice(ids, ["a", "b"], ["a", "b", "d"])).toEqual({ position: 3, chosen: true });
  expect(changedChoice(ids, ["a", "b"], ["a"])).toEqual({ position: 1, chosen: false });
});

it("names none when several options changed at once, nothing changed, or the option is unknown", () => {
  expect(changedChoice(ids, [], ["a", "b"])).toBeNull();
  expect(changedChoice(ids, "a", "a")).toBeNull();
  expect(changedChoice(ids, undefined, "zz")).toBeNull();
});

it("plays the option's note, or the plain tone when no single option changed", () => {
  const choice = vi.spyOn(cues, "choice").mockImplementation(() => {});
  const play = vi.spyOn(cues, "play").mockImplementation(() => {});
  playChoiceCue(ids, undefined, "b");
  expect(choice).toHaveBeenCalledWith(1, true);
  playChoiceCue(ids, ["a", "b"], []);
  expect(play).toHaveBeenCalledWith("deselect");
  vi.restoreAllMocks();
});
