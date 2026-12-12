import { cues } from "@/lib/audio/cues";

type Choice = string | readonly string[] | null | undefined | unknown;

const asSet = (value: Choice): Set<string> =>
  new Set(Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : typeof value === "string" && value ? [value] : []);

/**
 * Which option a change chose or unchose, by its place among `optionIds` (in screen order, 0 = A). Moving a single
 * answer from A to C reports C chosen. Null when the change is not one option (several at once, or nothing).
 */
export function changedChoice(optionIds: readonly string[], before: Choice, after: Choice): { position: number; chosen: boolean } | null {
  const had = asSet(before);
  const has = asSet(after);
  const added = [...has].filter(id => !had.has(id));
  const removed = [...had].filter(id => !has.has(id));
  const [id, chosen] = added.length === 1 ? [added[0]!, true] : added.length === 0 && removed.length === 1 ? [removed[0]!, false] : [null, false];
  if (id === null) return null;
  const position = optionIds.indexOf(id);
  return position < 0 ? null : { position, chosen };
}

/**
 * Plays the tone for a choice change: the chosen option's own note when it is one option, else the plain select or
 * deselect tone.
 */
export function playChoiceCue(optionIds: readonly string[], before: Choice, after: Choice): void {
  const change = changedChoice(optionIds, before, after);
  if (change) { cues.choice(change.position, change.chosen); return; }
  cues.play(asSet(after).size < asSet(before).size ? "deselect" : "select");
}
